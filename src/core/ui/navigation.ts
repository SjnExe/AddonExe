/** Single entry in a player's UI navigation history stack. */
export interface NavigationEntry {
  panelId: string;
  context?: Record<string, unknown>;
}

const maxHistoryDepth = 20;
const navigationStacks = new Map<string, NavigationEntry[]>();

/**
 * Checks whether two navigation entries refer to the same panel and shallow context keys.
 *
 * @param a First navigation entry.
 * @param b Second navigation entry.
 * @returns True if both entries match.
 */
function isSameEntry(a: NavigationEntry, b: NavigationEntry): boolean {
  if (a.panelId !== b.panelId) {
    return false;
  }
  const ctxA = a.context ?? {};
  const ctxB = b.context ?? {};
  const keysA = Object.keys(ctxA);
  const keysB = Object.keys(ctxB);
  if (keysA.length !== keysB.length) {
    return false;
  }
  for (const key of keysA) {
    if (ctxA[key] !== ctxB[key]) {
      return false;
    }
  }
  return true;
}

/**
 * Pushes a panel entry onto the player's navigation history stack, skipping consecutive duplicates.
 *
 * @param playerId Player unique identifier.
 * @param entry Panel identifier and optional context.
 */
export function pushNavigationEntry(playerId: string, entry: NavigationEntry): void {
  let stack = navigationStacks.get(playerId);
  if (!stack) {
    stack = [];
    navigationStacks.set(playerId, stack);
  }
  const top = stack[stack.length - 1];
  if (top && isSameEntry(top, entry)) {
    return;
  }
  stack.push(entry);
  if (stack.length > maxHistoryDepth) {
    stack.shift();
  }
}

/**
 * Replaces the top entry of the player's navigation stack without growing history depth.
 *
 * @param playerId Player unique identifier.
 * @param entry Replacement entry.
 */
export function replaceTopNavigationEntry(playerId: string, entry: NavigationEntry): void {
  const stack = navigationStacks.get(playerId);
  if (!stack || stack.length === 0) {
    navigationStacks.set(playerId, [entry]);
    return;
  }
  stack[stack.length - 1] = entry;
}

/**
 * Pops the most recent entry from the player's navigation stack.
 *
 * @param playerId Player unique identifier.
 * @returns The popped entry, or undefined if the stack was empty.
 */
export function popNavigationEntry(playerId: string): NavigationEntry | undefined {
  const stack = navigationStacks.get(playerId);
  if (!stack || stack.length === 0) {
    return undefined;
  }
  const entry = stack.pop();
  if (stack.length === 0) {
    navigationStacks.delete(playerId);
  }
  return entry;
}

/**
 * Returns the current top entry of the player's navigation stack without removing it.
 *
 * @param playerId Player unique identifier.
 * @returns The current top entry, or undefined if empty.
 */
export function peekNavigationEntry(playerId: string): NavigationEntry | undefined {
  const stack = navigationStacks.get(playerId);
  if (!stack || stack.length === 0) {
    return undefined;
  }
  return stack[stack.length - 1];
}

/**
 * Returns the current history depth for a player.
 *
 * @param playerId Player unique identifier.
 * @returns Number of entries in the stack.
 */
export function getNavigationDepth(playerId: string): number {
  return navigationStacks.get(playerId)?.length ?? 0;
}

/**
 * Clears all navigation history for a player (called on player leave or root panel reset).
 *
 * @param playerId Player unique identifier.
 */
export function clearNavigationHistory(playerId: string): void {
  navigationStacks.delete(playerId);
}
