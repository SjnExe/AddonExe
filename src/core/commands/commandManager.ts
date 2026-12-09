import {
  canBypassCommandCooldown,
  getRemainingCommandCooldown,
  setCommandCooldown,
} from '@core/commands/cooldownManager.js';
import { getConfig } from '@core/config/configManager.js';
import { getPlayer } from '@core/data/playerDataManager.js';
import { hasPermission } from '@core/permissions/permissionEngine.js';
import { frozenTag, noPermission } from '@core/utils/constants.js';
import { debugLog, errorLog, infoLog } from '@core/utils/logger.js';
import { formatCooldown } from '@core/utils/time.js';
import { isDefined, isNonEmptyString } from '@lib/guards.js';
import * as mc from '@minecraft/server';

// --- Type Definitions ---

const allowedWhenFrozen = new Set(['msg', 'reply', 'report']);

const paramTypeMap: Record<string, mc.CustomCommandParamType> = {
  player: mc.CustomCommandParamType.PlayerSelector,
  string: mc.CustomCommandParamType.String,
  text: mc.CustomCommandParamType.String, // For greedy strings
  int: mc.CustomCommandParamType.Integer,
  float: mc.CustomCommandParamType.Float,
  boolean: mc.CustomCommandParamType.Boolean,
  block: mc.CustomCommandParamType.BlockType,
  item: mc.CustomCommandParamType.ItemType,
  position: mc.CustomCommandParamType.String, // Reverted to string for safety
  target: mc.CustomCommandParamType.PlayerSelector,
};

export { CustomCommandParamType } from '@minecraft/server';

/** Represents a parameter for a custom command. */
export interface CommandParameter {
  /** The name of the parameter. */
  name: string;
  /** The data type of the parameter. */
  type:
    | 'player'
    | 'string'
    | 'text'
    | 'int'
    | 'float'
    | 'boolean'
    | 'block'
    | 'item'
    | 'position'
    | 'target'
    | mc.CustomCommandParamType;
  /** Whether the parameter is optional. */
  optional?: boolean;
  /** A list of possible values for an enum parameter, or a function that returns them. */
  enumOptions?: string[] | (() => string[]);
  /** A brief description of the parameter. */
  description?: string;
}

/** Represents the entity executing a command, which can be a player or the console. */
export type CommandExecutor =
  | mc.Player
  | {
      isConsole: true;
      sendMessage: (message: string | mc.RawMessage) => void;
    };

/** Represents the structure for defining a custom command. */
export interface CustomCommand {
  /** The primary name of the command. */
  name: string;
  /** A brief description of what the command does. */
  description: string;
  /** The UI category for the command. */
  category?: string;
  /** The required permission level to execute the command. Defaults to 0 (Owner). */
  permissionNode: string;
  /** An array of alternative names for the command. */
  aliases?: string[];
  /** An array of parameters the command accepts. */
  parameters?: CommandParameter[];
  /** The function to execute when the command is run. */
  execute: (executor: CommandExecutor, args: Record<string, unknown>) => void | Promise<void>;
  /** Whether the command can be run from the server console. Defaults to false. */
  allowConsole?: boolean;
  /** If true, the command will not be registered as a slash command. */
  disableSlashCommand?: boolean;
  /** A list of aliases that should not be registered as slash commands. */
  disabledSlashAliases?: string[];
  /** An alternative name to use for the slash command registration. */
  slashName?: string;
  /** Whether to hide the command from the help menu. */
  hidden?: boolean;
  /** Optional cooldown duration in seconds before the command can be re-executed by a player. */
  cooldown?: number;
}

/** Represents a single custom command definition or an array of command definitions exported from a command file. */
export type CommandModule = CustomCommand | CustomCommand[];

/** Manages the registration and execution of both slash and chat commands. */
class CommandManager {
  public commands: Map<string, CustomCommand> = new Map();
  public aliases: Map<string, string> = new Map();
  private readonly registeredSlashCommands = new Set<string>();
  private readonly prefix = 'exe'; // Namespace for all custom commands
  private readonly inFlightCommands = new Set<string>();
  private readonly vanillaCommands = new Set([
    'tp',
    'teleport',
    'kick',
    'list',
    'help',
    'clear',
    'difficulty',
    'gamemode',
    'gamerule',
    'give',
    'kill',
    'locate',
    'me',
    'msg',
    'op',
    'deop',
    'reload',
    'say',
    'save',
    'setblock',
    'setworldspawn',
    'spawnpoint',
    'stop',
    'summon',
    'tag',
    'tell',
    'testfor',
    'time',
    'title',
    'toggledownfall',
    'transfer',
    'w',
    'weather',
    'xp',
    '?',
  ]);

  constructor() {
    infoLog('[CommandManager] Subscribing to startup event for slash commands.');
    mc.system.beforeEvents.startup.subscribe(
      ({ customCommandRegistry }: { customCommandRegistry: mc.CustomCommandRegistry }) => {
        infoLog('[CommandManager] Startup event received. Registering slash commands...');
        for (const command of this.commands.values()) {
          if (command.disableSlashCommand === true) {
            continue;
          }

          // Register the primary command name
          this._registerSlashCommand(customCommandRegistry, command, command.slashName ?? command.name);

          // Register all aliases as separate slash commands
          if (isDefined(command.aliases)) {
            const disabledAliases = new Set((command.disabledSlashAliases ?? []).map((a) => a.toLowerCase()));
            for (const alias of command.aliases) {
              if (disabledAliases.has(alias.toLowerCase())) {
                continue; // Skip slash command registration for this alias
              }
              this._registerSlashCommand(customCommandRegistry, command, alias);
            }
          }
        }
      },
    );
  }

  /**
   * Registers a new command.
   *
   * @param {CustomCommand} commandOptions
   */
  register(commandOptions: CustomCommand) {
    const command: CustomCommand = { ...commandOptions };
    this.commands.set(command.name.toLowerCase(), command);

    if (isDefined(command.aliases)) {
      for (const alias of command.aliases) {
        this.aliases.set(alias.toLowerCase(), command.name.toLowerCase());
      }
    }
  }

  /**
   * Gets all registered commands.
   *
   * @returns {CustomCommand[]} An array of all registered commands.
   */
  getAllCommands(): CustomCommand[] {
    return [...this.commands.values()];
  }

  /**
   * The core command execution logic, shared by slash and chat commands.
   *
   * @private
   * @param {CommandExecutor} executor The player or a console identifier.
   * @param {CustomCommand} command The command to execute.
   * @param {Record<string, unknown>} args The parsed arguments for the command.
   */
  private _executeCommand(executor: CommandExecutor, command: CustomCommand, args: Record<string, unknown>) {
    let config: unknown;
    try {
      config = getConfig();
    } catch {
      // Config not loaded
    }

    if (!isDefined(config)) {
      if ('sendMessage' in executor) {
        executor.sendMessage('§cServer is starting up. Please wait...');
      }
      return;
    }

    const isPlayer = 'id' in executor;

    if (isPlayer) {
      this._executePlayerCommand(executor, command, args);
    } else {
      this._executeConsoleCommand(executor, command, args);
    }
  }

  private _executeConsoleCommand(
    executor: { isConsole: true; sendMessage: (message: string | mc.RawMessage) => void },
    command: CustomCommand,
    args: Record<string, unknown>,
  ) {
    if (command.allowConsole !== true) {
      executor.sendMessage(`[CommandManager] Command '${command.name}' cannot be run from the console.`);
      return;
    }
    mc.system.run(() => {
      try {
        const result = command.execute(executor, args);
        if (result instanceof Promise) {
          void result.catch((error: unknown) => {
            const stack = error instanceof Error ? error.stack : String(error);
            executor.sendMessage(`[CommandManager] Error executing async console command '${command.name}': ${stack}`);
          });
        }
      } catch (error: unknown) {
        const stack = error instanceof Error ? error.stack : String(error);
        executor.sendMessage(`[CommandManager] Error executing console command '${command.name}': ${stack}`);
      }
    });
  }

  private _executePlayerCommand(player: mc.Player, command: CustomCommand, args: Record<string, unknown>) {
    if (!player.isValid) {
      return;
    }

    if (typeof player.hasTag === 'function' && player.hasTag(frozenTag)) {
      if (!allowedWhenFrozen.has(command.name.toLowerCase()) && !hasPermission(player, 'group.admin')) {
        player.sendMessage('§cYou cannot use commands while frozen (except /xmsg, /r, and /report).');
        return;
      }
    }

    // Permission Check
    if (!hasPermission(player, command.permissionNode)) {
      player.sendMessage(noPermission);
      return;
    }

    // Cooldown Check
    const playerId = player.id;
    const inFlightKey = `${playerId}:${command.name.toLowerCase()}`;
    if (this.inFlightCommands.has(inFlightKey)) {
      player.sendMessage('§eThis command is already executing. Please wait.');
      return;
    }

    const hasCooldown = isDefined(command.cooldown) && command.cooldown > 0 && !canBypassCommandCooldown(player);
    if (hasCooldown) {
      const remaining = getRemainingCommandCooldown(playerId, command.name);
      if (remaining > 0) {
        player.sendMessage(`§cPlease wait ${formatCooldown(remaining)} before using /${command.name} again.`);
        return;
      }
    }

    const applyCooldown = () => {
      if (hasCooldown && isDefined(command.cooldown) && player.isValid !== false) {
        setCommandCooldown(playerId, command.name, command.cooldown);
      }
    };

    this.inFlightCommands.add(inFlightKey);

    // Execute Command
    mc.system.run(() => {
      if (!player.isValid) {
        this.inFlightCommands.delete(inFlightKey);
        return;
      }
      try {
        const result = command.execute(player, args);
        if (result instanceof Promise) {
          void result
            .then(() => {
              applyCooldown();
            })
            .catch((error: unknown) => {
              const stack = error instanceof Error ? error.stack : String(error);
              const pName = player.isValid ? player.name : 'Unknown';
              errorLog(
                `[CommandManager] Error executing async command '${command.name}' for player '${pName}': ${stack}`,
              );
              if (player.isValid) {
                player.sendMessage('§cAn unexpected error occurred while running this command.');
              }
            })
            .finally(() => {
              this.inFlightCommands.delete(inFlightKey);
            });
        } else {
          this.inFlightCommands.delete(inFlightKey);
          applyCooldown();
        }
      } catch (error: unknown) {
        this.inFlightCommands.delete(inFlightKey);
        const stack = error instanceof Error ? error.stack : String(error);
        const pName = player.isValid ? player.name : 'Unknown';
        errorLog(`[CommandManager] Error executing command '${command.name}' for player '${pName}': ${stack}`);
        if (player.isValid) {
          player.sendMessage('§cAn unexpected error occurred while running this command.');
        }
      }
    });
  }

  /**
   * Generates a usage string for a command.
   *
   * @param {CustomCommand} command
   * @returns {string} E.g. "Usage: /gm [s|c|a] <target>"
   */
  getUsageString(command: CustomCommand): string {
    const params = command.parameters ?? [];
    const parts = params.map((p) => {
      if (p.optional === true) {
        return `[${p.name}]`;
      } else {
        const options = typeof p.enumOptions === 'function' ? p.enumOptions() : p.enumOptions;
        if (isDefined(options) && options.length <= 4) {
          return `<${options.join('|')}>`;
        }
        return `<${p.name}>`;
      }
    });
    return `Usage: /${command.name} ${parts.join(' ')}`;
  }

  /**
   * Registers a single slash command or alias.
   *
   * @private
   * @param {mc.CustomCommandRegistry} customCommandRegistry The registry object from the startup event.
   * @param {CustomCommand} command The command definition.
   * @param {string} name The name to register (either primary or an alias).
   * @param {boolean} isRetry Whether this is a retry attempt (e.g. after collision).
   */
  private _registerSlashCommand(
    customCommandRegistry: mc.CustomCommandRegistry,
    command: CustomCommand,
    name: string,
    isRetry = false,
  ) {
    const normalizedName = name.toLowerCase();
    if (this.registeredSlashCommands.has(normalizedName)) {
      return;
    }

    debugLog(`[CommandManager] Attempting to register slash command: ${normalizedName}`);

    // Check for vanilla collision before registering
    if (!isRetry && this.vanillaCommands.has(normalizedName)) {
      const newName = `x${normalizedName}`;
      debugLog(`[CommandManager] Collision detected for '${normalizedName}'. Retrying as '${newName}'.`);
      this._registerSlashCommand(customCommandRegistry, command, newName, true);
      return;
    }

    const commandData = this.prepareCommandData(command, normalizedName, customCommandRegistry);

    const commandCallback = (origin: mc.CustomCommandOrigin, ...rawArgs: unknown[]) => {
      const sourceEntity = origin.sourceEntity;
      const executor: CommandExecutor =
        sourceEntity instanceof mc.Player
          ? sourceEntity
          : {
              isConsole: true,
              sendMessage: (msg: string | mc.RawMessage) => {
                if (typeof msg === 'string') {
                  errorLog(msg.replaceAll(/§[0-9a-fklmnor]/g, ''));
                } else {
                  errorLog(JSON.stringify(msg));
                }
              },
            };

      // Prepare and type-cast arguments in Bedrock's [mandatory..., optional...] parameter order
      const rawParams = command.parameters ?? [];
      const orderedParams = [
        ...rawParams.filter((p) => p.optional !== true),
        ...rawParams.filter((p) => p.optional === true),
      ];
      const parsedArgs: Record<string, unknown> = {};
      for (const [i, param] of orderedParams.entries()) {
        if (isDefined(rawArgs[i]) && isDefined(param)) {
          let value = rawArgs[i];
          // Type-cast numbers and booleans if provided as raw strings
          if (param.type === 'int') {
            const parsed = typeof value === 'number' ? value : Number.parseInt(String(value), 10);
            if (!Number.isNaN(parsed)) {
              value = Math.floor(parsed);
            }
          } else if (param.type === 'float') {
            const parsed = typeof value === 'number' ? value : Number.parseFloat(String(value));
            if (!Number.isNaN(parsed)) {
              value = parsed;
            }
          } else if (param.type === 'boolean' && typeof value === 'string') {
            value = value.toLowerCase() === 'true';
          }

          // Filter vanished players for slash commands
          if (
            (param.type === 'player' || param.type === 'target') &&
            Array.isArray(value) &&
            'id' in executor // Only filter if executor is a player
          ) {
            // Level 2 (Mod) and below can see vanished players
            if (!hasPermission(executor, 'group.mod')) {
              value = (value as mc.Player[]).filter((target) => {
                const targetData = getPlayer(target.id);
                return !(isDefined(targetData) && targetData.isVanished);
              });
            }
          }
          parsedArgs[param.name] = value;
        }
      }
      this._executeCommand(executor, command, parsedArgs);

      return undefined;
    };

    try {
      customCommandRegistry.registerCommand(commandData, commandCallback);
      this.registeredSlashCommands.add(normalizedName);
      debugLog(`[CommandManager] Successfully registered slash command: ${normalizedName}`);
    } catch (error: unknown) {
      const errStr = String(error);
      if (errStr.includes('already in use') && !isRetry) {
        const newName = `x${normalizedName}`;
        errorLog(`[CommandManager] Command alias '${normalizedName}' collision. Retrying as '${newName}'.`);
        this._registerSlashCommand(customCommandRegistry, command, newName, true);
        return;
      }
      if (error instanceof Error) {
        errorLog(`[CommandManager] Failed to register slash command '${normalizedName}':`, error);
      }
    }
  }

  /**
   * Prepares the command data for registration with the Minecraft API.
   *
   * @private
   * @param {CustomCommand} command The command definition.
   * @param {string} nameOverride The specific name to use for this registration (main name or alias).
   * @param {mc.CustomCommandRegistry} registry The custom command registry for enum registration.
   * @returns {mc.CustomCommand} The formatted command data.
   */
  private prepareCommandData(
    command: CustomCommand,
    nameOverride: string,
    registry: mc.CustomCommandRegistry,
  ): mc.CustomCommand {
    const slashCommandName = isNonEmptyString(nameOverride) ? nameOverride : (command.slashName ?? command.name);
    const mandatoryParameters = (command.parameters ?? [])
      .filter((p) => p.optional !== true)
      .map((p) => this.formatParameter(p, slashCommandName, registry));
    const optionalParameters = (command.parameters ?? [])
      .filter((p) => p.optional === true)
      .map((p) => this.formatParameter(p, slashCommandName, registry));

    return {
      name: `${this.prefix}:${slashCommandName}`,
      description: command.description,
      permissionLevel: mc.CommandPermissionLevel.Any,
      mandatoryParameters,
      optionalParameters,
    };
  }

  /**
   * Formats a parameter for registration with the Minecraft API.
   *
   * @private
   * @param {CommandParameter} param The parameter definition.
   * @param {string} commandName The name of the command (for unique enum naming).
   * @param {mc.CustomCommandRegistry} registry The custom command registry for enum registration.
   * @returns {mc.CustomCommandParameter} The formatted parameter data.
   */
  private formatParameter(
    param: CommandParameter,
    commandName: string,
    registry: mc.CustomCommandRegistry,
  ): mc.CustomCommandParameter {
    // --- Enum Handling ---
    if (isDefined(param.enumOptions) && isDefined(registry)) {
      const options = typeof param.enumOptions === 'function' ? param.enumOptions() : param.enumOptions;

      if (Array.isArray(options) && options.length > 0) {
        const safeCmdName = (isNonEmptyString(commandName) ? commandName : 'cmd').replaceAll(/\W/g, '');
        const safeParamName = param.name.replaceAll(/\W/g, '');
        const enumName = `${this.prefix}:${safeCmdName}_${safeParamName}`;

        try {
          registry.registerEnum(enumName, options);
        } catch (error: unknown) {
          // Ignore if enum already exists (e.g. alias sharing same params)
          // But log other errors to debug issues
          const errStr = String(error);
          if (!errStr.includes('already exists')) {
            errorLog(`[CommandManager] Failed to register enum '${enumName}': ${errStr}`);
          }
        }

        return {
          name: param.name,
          type: mc.CustomCommandParamType.Enum,
          enumName: enumName,
        };
      }
    }

    // --- Standard Types ---
    const type =
      typeof param.type === 'string'
        ? paramTypeMap[param.type.toLowerCase()]
        : (param.type as mc.CustomCommandParamType);

    if (!isDefined(type)) {
      errorLog(
        `[CommandManager] Unknown parameter type '${String(param.type)}' for parameter '${param.name}'. Defaulting to String.`,
      );
      return {
        name: param.name,
        type: mc.CustomCommandParamType.String,
      };
    }

    return {
      name: param.name,
      type: type,
    };
  }
}

export const commandManager = new CommandManager();
