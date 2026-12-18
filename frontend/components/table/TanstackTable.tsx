"use client";
// import node module libraries
import React, { Fragment, useEffect, useRef, useState } from "react";
import { Table } from "react-bootstrap";
import { ChevronUp, ChevronDown } from "react-feather";
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  ColumnDef,
  SortingState,
  RowSelectionState,
} from "@tanstack/react-table";

// import custom components
import GlobalFilter from "./GlobalFilter";
import TablePagination from "./TablePagination";

// Pilihan jumlah data per halaman: 10, 20, ..., 100
const PILIHAN_JUMLAH_BARIS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];

interface TanstackTableProps<TData> {
  data: TData[];
  columns: ColumnDef<TData, unknown>[];
  filter?: boolean;
  pagination?: boolean;
  filterPlaceholder?: string;
  header?: boolean;
  onRowClick?: (row: TData) => void;
  showIcon?: boolean;
  className?: string;
  tableClass?: string;
  tdClass?: string;
  isSortable?: boolean;
  /**
   * Bila diisi, halaman tabel TIDAK kembali ke halaman 1 saat data berubah (mis. setelah
   * edit/simpan), dan hanya kembali ke halaman 1 saat nilai ini berubah (mis. kata kunci
   * pencarian atau filter). Tanpa prop ini perilakunya tetap seperti semula.
   */
  resetHalamanKey?: string | number;
  /**
   * Bila diisi, di bawah tabel muncul pilihan jumlah data per halaman (mis. 10, 20, ..., 100).
   * Pilihan terakhir pengguna diingat di browser dengan kunci ini.
   */
  jumlahBarisKey?: string;
}

function TanstackTable<TData>({
  data,
  columns,
  filter = false,
  pagination = false,
  filterPlaceholder,
  header = true,
  onRowClick,
  showIcon,
  className,
  tableClass,
  tdClass,
  isSortable = false,
  resetHalamanKey,
  jumlahBarisKey,
  ...props
}: TanstackTableProps<TData>) {
  const [filtering, setFiltering] = useState<string>("");
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [sorting, setSorting] = useState<SortingState>([]);

  // Jumlah baris per halaman: 10 (bawaan) atau pilihan terakhir pengguna (disimpan di browser)
  const [jumlahBarisAwal] = useState<number>(() => {
    if (!jumlahBarisKey || typeof window === "undefined") return 10;
    try {
      const n = Number(window.localStorage.getItem(jumlahBarisKey));
      return PILIHAN_JUMLAH_BARIS.includes(n) ? n : 10;
    } catch {
      return 10;
    }
  });
  const simpanJumlahBaris = (n: number) => {
    if (!jumlahBarisKey) return;
    try {
      window.localStorage.setItem(jumlahBarisKey, String(n));
    } catch {
      /* penyimpanan browser tidak tersedia: abaikan */
    }
  };

  const table = useReactTable<TData>({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
    enableSorting: isSortable,
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageIndex: 0, pageSize: jumlahBarisAwal } },
    getFilteredRowModel: getFilteredRowModel(),
    state: {
      globalFilter: filtering,
      rowSelection: rowSelection,
      sorting,
    },
    onSortingChange: setSorting,
    getSortedRowModel: getSortedRowModel(),
    onRowSelectionChange: setRowSelection,
    enableRowSelection: true,
    onGlobalFilterChange: setFiltering,
    autoResetPageIndex: resetHalamanKey === undefined ? undefined : false,
    debugTable: false,
  });

  // Pencarian/filter berubah -> kembali ke halaman 1
  const keySebelumnya = useRef(resetHalamanKey);
  useEffect(() => {
    if (resetHalamanKey === undefined || keySebelumnya.current === resetHalamanKey) return;
    keySebelumnya.current = resetHalamanKey;
    table.setPageIndex(0);
  }, [resetHalamanKey, table]);

  // Data berkurang (mis. setelah hapus) sampai halaman ini kosong -> pindah ke halaman terakhir yang ada
  const jumlahHalaman = table.getPageCount();
  const halamanSekarang = table.getState().pagination.pageIndex;
  useEffect(() => {
    if (resetHalamanKey !== undefined && jumlahHalaman > 0 && halamanSekarang >= jumlahHalaman) {
      table.setPageIndex(jumlahHalaman - 1);
    }
  }, [resetHalamanKey, jumlahHalaman, halamanSekarang, table]);

  const hasTableData = Array.isArray(data) && data?.length > 0;

  if (!hasTableData) {
    return (
      <div className="text-center p-5">
        <p className="text-muted mb-0">No data available</p>
      </div>
    );
  }
  return (
    <Fragment>
      {filter && (
        <GlobalFilter
          filtering={filtering}
          setFiltering={setFiltering}
          placeholder={filterPlaceholder}
          table={table}
        />
      )}

      <div className={className ? className : "table-responsive table-card"}>
        <Table
          className={
            tableClass ? tableClass : "text-nowrap table-centered mt-0"
          }
          style={{ width: "100%" }}
          id="example"
          {...props}
        >
          {header && (
            <thead className="bg-light">
              {table.getHeaderGroups().map((headerGroup) => (
                <tr key={headerGroup.id}>
                  {headerGroup.headers.map((header) => (
                    <th
                      key={header.id}
                      data-column-id={header.column.id}
                      onClick={header.column.getToggleSortingHandler()}
                      colSpan={header.colSpan}
                    >
                      {header.isPlaceholder ? null : (
                        <div
                          {...{
                            className: header.column.getCanSort()
                              ? "sorting"
                              : "",
                          }}
                        >
                          {flexRender(
                            header.column.columnDef.header,
                            header.getContext()
                          )}
                          {/* Chevron bawaan disembunyikan bila kolom memakai
                              ikon sorting custom (meta.hideDefaultSortIcon),
                              agar tidak double dengan ikon tersebut. */}
                          {!header.column.columnDef.meta?.hideDefaultSortIcon &&
                            ({
                              asc: <ChevronUp size={16} />,
                              desc: <ChevronDown size={16} />,
                            }[header.column.getIsSorted() as string] ?? null)}
                        </div>
                      )}
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
          )}

          <tbody>
            {table.getRowModel().rows.map((row) => (
              <tr
                key={row.id}
                onClick={
                  onRowClick ? () => onRowClick(row.original) : undefined
                }
                style={onRowClick ? { cursor: "pointer" } : undefined}
              >
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id} data-column-id={cell.column.id} className={tdClass}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </Table>
      </div>

      {pagination && (
        <TablePagination
          table={table}
          hasIcon={showIcon}
          pilihanJumlahBaris={jumlahBarisKey ? PILIHAN_JUMLAH_BARIS : undefined}
          onUbahJumlahBaris={simpanJumlahBaris}
        />
      )}
    </Fragment>
  );
}

export default TanstackTable;
