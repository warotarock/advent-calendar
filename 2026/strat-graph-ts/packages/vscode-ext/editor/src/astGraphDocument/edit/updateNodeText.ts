import { escapeForQuote, getLineIndent } from '../shared/textUtils';
import { parseStratGraphDocument } from '../parse/parseStratGraphDocument';

// ノードのラベル文字列リテラルをソース上で書き換える
export function updateNodeLabelText(text: string, id: string, label: string): string | undefined {
  const parseResult = parseStratGraphDocument(text);
  const node = parseResult.nodesById.get(id);
  if (!node || !node.labelRange || !node.labelQuote) {
    return undefined;
  }

  const escaped = escapeForQuote(label, node.labelQuote);
  const replacement = `${node.labelQuote}${escaped}${node.labelQuote}`;
  return text.slice(0, node.labelRange.start) + replacement + text.slice(node.labelRange.end);
}

// ノードの left/top 座標値をソース上で書き換える（なければ挿入する）
export function updateNodePositionText(text: string, id: string, x: number, y: number): string | undefined {
  const parseResult = parseStratGraphDocument(text);
  const node = parseResult.nodesById.get(id);
  if (!node) {
    return undefined;
  }

  if (node.leftValueRange && node.topValueRange) {
    if (node.leftValueRange.start < node.topValueRange.start) {
      const nextText =
        text.slice(0, node.leftValueRange.start) +
        String(x) +
        text.slice(node.leftValueRange.end, node.topValueRange.start) +
        String(y) +
        text.slice(node.topValueRange.end);
      return nextText;
    }

    const nextText =
      text.slice(0, node.topValueRange.start) +
      String(y) +
      text.slice(node.topValueRange.end, node.leftValueRange.start) +
      String(x) +
      text.slice(node.leftValueRange.end);
    return nextText;
  }

  if (typeof node.optionsObjectInsertPos === 'number') {
    const insertIndent = `${getLineIndent(text, node.optionsObjectInsertPos)}  `;
    const insertText = `\n${insertIndent}left: ${x},\n${insertIndent}top: ${y},`;
    return text.slice(0, node.optionsObjectInsertPos) + insertText + text.slice(node.optionsObjectInsertPos);
  }

  return undefined;
}

// ノードの left/top/width/height をソース上で書き換える（なければ挿入する）
export function updateNodeRectText(
  text: string,
  id: string,
  x: number,
  y: number,
  width?: number,
  height?: number
): string | undefined {
  const parseResult = parseStratGraphDocument(text);
  const node = parseResult.nodesById.get(id);
  if (!node) {
    return undefined;
  }

  // 置換対象のプロパティ範囲を収集し、ファイル後方から置換してオフセットずれを防ぐ
  type Replacement = { start: number; end: number; value: string };
  const replacements: Replacement[] = [];

  if (node.leftValueRange) {
    replacements.push({ start: node.leftValueRange.start, end: node.leftValueRange.end, value: String(x) });
  }
  if (node.topValueRange) {
    replacements.push({ start: node.topValueRange.start, end: node.topValueRange.end, value: String(y) });
  }
  if (width !== undefined && node.widthValueRange) {
    replacements.push({ start: node.widthValueRange.start, end: node.widthValueRange.end, value: String(width) });
  }
  if (height !== undefined && node.heightValueRange) {
    replacements.push({ start: node.heightValueRange.start, end: node.heightValueRange.end, value: String(height) });
  }

  // 降順にソート
  replacements.sort((a, b) => b.start - a.start);

  let updatedText = text;
  for (const r of replacements) {
    updatedText = updatedText.slice(0, r.start) + r.value + updatedText.slice(r.end);
  }

  // 存在しなかったプロパティがあれば、オプションオブジェクト末尾に挿入
  const missingProps: string[] = [];
  if (!node.leftValueRange) missingProps.push(`left: ${x}`);
  if (!node.topValueRange) missingProps.push(`top: ${y}`);
  if (width !== undefined && !node.widthValueRange) missingProps.push(`width: ${width}`);
  if (height !== undefined && !node.heightValueRange) missingProps.push(`height: ${height}`);

  if (missingProps.length > 0 && typeof node.optionsObjectInsertPos === 'number') {
    // 既存の置換で optionsObjectInsertPos の位置が変わっている可能性があるため、再度パースするか差分計算する
    const delta = updatedText.length - text.length;
    const insertPos = node.optionsObjectInsertPos + delta;
    const insertIndent = `${getLineIndent(updatedText, insertPos)}  `;
    const insertText = `\n${missingProps.map((p) => `${insertIndent}${p},`).join('\n')}`;
    updatedText = updatedText.slice(0, insertPos) + insertText + updatedText.slice(insertPos);
  }

  return updatedText;
}
