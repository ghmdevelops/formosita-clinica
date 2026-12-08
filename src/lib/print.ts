/** Abre uma janela de impressao com o HTML dado ("Salvar como PDF" no navegador). So no navegador. */
export function printHtml(title: string, bodyHtml: string): void {
  const win = window.open("", "_blank", "width=900,height=1000");
  if (!win) return;
  const css =
    "body{font-family:system-ui,sans-serif;color:#222;padding:32px}h1{font-size:22px;margin:0}h2{font-size:15px;margin:22px 0 6px}p{margin:4px 0;color:#555;font-size:13px}table{width:100%;border-collapse:collapse;font-size:12px}th,td{border-bottom:1px solid #ddd;padding:6px 8px;text-align:left}th{background:#f6f1f4}td.n,th.n{text-align:right}.total td{font-weight:700;border-top:2px solid #999}";
  win.document.write(`<html><head><meta charset="utf-8"><title>${title}</title><style>${css}</style></head><body>${bodyHtml}<script>window.onload=()=>window.print()</script></body></html>`);
  win.document.close();
}

export const escapeHtml = (text: string): string => text.replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char] ?? char);
