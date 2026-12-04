// Export utilities for match records
// XLSX (SheetJS, MIT), CSV (native), PDF (jsPDF, MIT) - all free/open-source

import * as XLSX from "xlsx";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

// CSV export utility
export const exportToCSV = (filename: string, rows: any[][]) => {
  if (!rows || rows.length === 0) return;
  const csvContent = rows.map((row) =>
    row
      .map((cell) => {
        if (cell === null || cell === undefined) return "";
        if (typeof cell === "object") return JSON.stringify(cell);
        const str = String(cell);
        return `"${str.replace(/"/g, "\"\"")}"`;
      })
      .join(",")
  ).join("\n");

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  downloadBlob(blob, filename.endsWith(".csv") ? filename : `${filename}.csv`);
};

// JSON export utility
export const exportToJSON = (filename: string, data: any) => {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  downloadBlob(blob, filename.endsWith(".json") ? filename : `${filename}.json`);
};

// XLSX export - multi-sheet workbook
export const exportToXLSX = (filename: string, sheets: { name: string; data: any[][] }[]) => {
  const wb = XLSX.utils.book_new();
  sheets.forEach((sheet) => {
    const ws = XLSX.utils.aoa_to_sheet(sheet.data);
    XLSX.utils.book_append_sheet(wb, ws, sheet.name.substring(0, 31));
  });
  XLSX.writeFile(wb, filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`);
};

// PDF export - printable match summary
export const exportToPDF = (title: string, sections: { heading: string; rows: any[][] }[]) => {
  const doc = new jsPDF();
  let y = 14;
  doc.setFontSize(16);
  doc.text(title, 14, y);
  y += 8;
  sections.forEach((section) => {
    doc.setFontSize(12);
    doc.text(section.heading, 14, y);
    y += 4;
    autoTable(doc, {
      startY: y + 2,
      head: section.rows.length > 0 ? [section.rows[0]] : [],
      body: section.rows.slice(1),
      margin: { left: 14, right: 14 },
      styles: { fontSize: 9 },
    });
    const lastTable = (doc as any).lastAutoTable;
    y = (lastTable ? lastTable.finalY : y) + 8;
    if (y > 260) {
      doc.addPage();
      y = 14;
    }
  });
  doc.save(`${title}.pdf`);
};

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
