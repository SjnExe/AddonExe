/**
 * Formats a string by replacing placeholders with values from a context object.
 *
 * @param template The string template with placeholders like {key}.
 * @param context An object containing the values to substitute.
 * @returns The formatted string.
 */
const colorCodeRegex = /§[0-9a-fk-or]/gi;
const unescapedPercentRegex = /%(?!%)/g;

/**
 * Strips Minecraft color codes from a string.
 *
 * @param text The string to strip color codes from.
 * @returns The string with color codes removed.
 */
export function stripColorCodes(text: string): string {
  return text.replace(colorCodeRegex, '');
}

/**
 * Escapes single '%' signs to '%%' so Minecraft Bedrock's C++ I18n/printf renderer does not strip '%' in chat messages
 * or UI forms.
 *
 * @param text Input string to escape.
 * @returns Escaped string safe for Bedrock chat/UI rendering.
 */
export function escapeBedrockPercent(text: string): string {
  if (!text || !text.includes('%')) {
    return text;
  }
  return text.replace(unescapedPercentRegex, '%%');
}

export function formatString(template: string, context: Record<string, string | number | boolean>): string {
  if (!template) {
    return '';
  }
  // Replace \n with actual newlines first
  let message = template.replaceAll(String.raw`\n`, '\n');

  // Replace placeholders using replaceAll without RegExp overhead
  for (const key in context) {
    if (Object.prototype.hasOwnProperty.call(context, key)) {
      message = message.replaceAll(`{${key}}`, String(context[key]));
    }
  }
  return message;
}
