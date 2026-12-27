import { escapeForQuote, getLineIndent } from '../shared/textUtils';
import { parseStratGraphDocument } from '../parse/parseStratGraphDocument';

// グループの left/top/width/height 座標・サイズ値をソース上で書き換える
export function updateGroupRectText(
  text: string,
  idOrKey: string,
  x: number,
  y: number,
  width: number,
  height: number
): string | undefined {
  const parseResult = parseStratGraphDocument(text);
  if (!parseResult.groupsById) {
    return undefined;
  }

  const group = parseResult.groupsById.get(idOrKey);
  if (!group) {
    return undefined;
  }

  type Replacement = { start: number; end: number; value: string };
  const replacements: Replacement[] = [];

  if (group.leftValueRange) {
    replacements.push({ start: group.leftValueRange.start, end: group.leftValueRange.end, value: String(x) });
  }
  if (group.topValueRange) {
    replacements.push({ start: group.topValueRange.start, end: group.topValueRange.end, value: String(y) });
  }
  if (group.widthValueRange) {
    replacements.push({ start: group.widthValueRange.start, end: group.widthValueRange.end, value: String(width) });
  }
  if (group.heightValueRange) {
    replacements.push({ start: group.heightValueRange.start, end: group.heightValueRange.end, value: String(height) });
  }

  // 降順にソートして後方から置換
  replacements.sort((a, b) => b.start - a.start);

  let updatedText = text;
  for (const r of replacements) {
    updatedText = updatedText.slice(0, r.start) + r.value + updatedText.slice(r.end);
  }

  // 存在しなかったプロパティがあれば挿入
  const missingProps: string[] = [];
  if (!group.leftValueRange) missingProps.push(`left: ${x}`);
  if (!group.topValueRange) missingProps.push(`top: ${y}`);
  if (!group.widthValueRange) missingProps.push(`width: ${width}`);
  if (!group.heightValueRange) missingProps.push(`height: ${height}`);

  if (missingProps.length > 0 && typeof group.optionsObjectInsertPos === 'number') {
    const delta = updatedText.length - text.length;
    const insertPos = group.optionsObjectInsertPos + delta;
    const insertIndent = `${getLineIndent(updatedText, insertPos)}  `;
    const insertText = `\n${missingProps.map((p) => `${insertIndent}${p},`).join('\n')}`;
    updatedText = updatedText.slice(0, insertPos) + insertText + updatedText.slice(insertPos);
  }

  return updatedText;
}
