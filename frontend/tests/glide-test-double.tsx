import type { CompactSelection, DataEditorProps, GridCell } from '@glideapps/glide-data-grid';

// Only the Canvas renderer is replaced. The production adapter and Glide selection type run normally.
// These DOM controls are test drivers, not production accessibility or Canvas rendering coverage.
export const gridAdapter: { props?: DataEditorProps } = {};
function display(cell: GridCell) {
  if ('displayData' in cell && typeof cell.displayData === 'string') return cell.displayData;
  if ('data' in cell) return Array.isArray(cell.data) ? cell.data.join(', ') : String(cell.data);
  return '';
}
export function createGridTestDouble(Selection: typeof CompactSelection) {
  return function GridTestDouble(props: DataEditorProps) {
    gridAdapter.props = props;
    const selected = props.gridSelection?.rows ?? Selection.empty();
    const choose = (rows: CompactSelection) =>
      props.onGridSelectionChange?.({
        ...props.gridSelection,
        rows,
        columns: Selection.empty(),
      });
    const clickHeader = (index: number, x: number, y: number) => {
      const column = props.columns[index];
      const width = 'width' in column ? column.width : 150;
      props.onHeaderClicked?.(index, {
        localEventX: x,
        localEventY: y,
        bounds: { x: 0, y: 0, width, height: 40 },
        isEdge: false,
      } as never);
    };
    const labelIndex = props.columns.findIndex(
      (column) => column.id === 'name' || column.id === 'orderNumber',
    );
    return (
      <table aria-label="Glide Canvas 대역">
        <thead>
          <tr>
            {props.rowMarkers !== 'none' && <th />}
            {props.columns.map((column, index) => (
              <th key={column.id}>
                <button onClick={() => clickHeader(index, 10, 20)}>{column.title}</button>
                <button
                  aria-label={`${column.title} 오름차순`}
                  onClick={() =>
                    clickHeader(index, ('width' in column ? column.width : 150) - 14, 14)
                  }
                >
                  ▲
                </button>
                <button
                  aria-label={`${column.title} 내림차순`}
                  onClick={() =>
                    clickHeader(index, ('width' in column ? column.width : 150) - 14, 26)
                  }
                >
                  ▼
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: props.rows }, (_, row) => (
            <tr key={row}>
              {props.rowMarkers !== 'none' && (
                <td>
                  <input
                    type="checkbox"
                    aria-label={`${display(props.getCellContent([Math.max(0, labelIndex), row]))} 선택`}
                    checked={selected.hasIndex(row)}
                    onChange={() =>
                      choose(selected.hasIndex(row) ? selected.remove(row) : selected.add(row))
                    }
                  />
                </td>
              )}
              {props.columns.map((column, col) => (
                <td key={column.id}>{display(props.getCellContent([col, row]))}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    );
  };
}
