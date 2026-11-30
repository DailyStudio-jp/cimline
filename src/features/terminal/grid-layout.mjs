export function isSingleRowTerminalGrid(paneCount, visibleColumns) {
  return paneCount > 0 && paneCount <= visibleColumns;
}
