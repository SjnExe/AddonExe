/** Control widget types supported in generated configuration forms. */
export type UIControlType = 'toggle' | 'textField' | 'dropdown';

/** Schema entry for a single configurable setting in a config panel. */
export interface ConfigSetting {
  /** The dot-separated path to the setting in the config object (e.g., 'tpa.enabled'). */
  key: string;
  /** The user-friendly label for the setting in the UI. */
  label: string;
  /** The type of UI control to use for this setting. */
  type: UIControlType;
  /** For 'dropdown' type, the list of available option strings. */
  options?: string[];
  /** A short description of the setting, shown as a tooltip or help text. */
  description?: string;
  /** Optional override for the config source of this specific setting. */
  configSource?: string;
}

/** Schema definition for a configuration category panel. */
export interface ConfigCategory {
  /** A unique identifier for the category. */
  id: string;
  /** The title of the category panel. */
  title: string;
  /** The icon texture path for the category button. */
  icon: string;
  /** The source of the configuration (e.g., 'spawn'). Defaults to 'main'. */
  configSource?: string;
  /** The configuration category this system belongs to (e.g., 'Economy', 'Moderation'). */
  category?: string;
  /** Whether this panel should be hidden from the main configuration menu (for sub-panels). */
  hidden?: boolean;
  /** An array of settings within this category. */
  settings: ConfigSetting[];
}

const setting = (
  type: UIControlType,
  key: string,
  label: string,
  description?: string,
  configSource?: string,
  options?: string[],
): ConfigSetting => ({
  key,
  label,
  type,
  ...(options !== undefined ? { options } : {}),
  ...(description !== undefined ? { description } : {}),
  ...(configSource !== undefined ? { configSource } : {}),
});

/**
 * Creates a boolean toggle config setting schema entry.
 *
 * @param key Dot-separated configuration path.
 * @param label Display label in the config UI.
 * @param description Optional tooltip or help description.
 * @param configSource Optional config source identifier override.
 * @returns Configured toggle setting entry.
 */
export const toggle = (key: string, label: string, description?: string, configSource?: string): ConfigSetting =>
  setting('toggle', key, label, description, configSource);

/**
 * Creates a text input config setting schema entry.
 *
 * @param key Dot-separated configuration path.
 * @param label Display label in the config UI.
 * @param description Optional tooltip or help description.
 * @param configSource Optional config source identifier override.
 * @returns Configured text field setting entry.
 */
export const textField = (key: string, label: string, description?: string, configSource?: string): ConfigSetting =>
  setting('textField', key, label, description, configSource);

/**
 * Creates a dropdown selector config setting schema entry.
 *
 * @param key Dot-separated configuration path.
 * @param label Display label in the config UI.
 * @param options Available string options for selection.
 * @param description Optional tooltip or help description.
 * @param configSource Optional config source identifier override.
 * @returns Configured dropdown setting entry.
 */
export const dropdown = (
  key: string,
  label: string,
  options: string[],
  description?: string,
  configSource?: string,
): ConfigSetting => setting('dropdown', key, label, description, configSource, options);
