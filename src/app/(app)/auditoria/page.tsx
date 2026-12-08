"use client";

import { ScrollText } from "lucide-react";
import { useSession } from "@/components/auth-provider";
import { EmptyState, LoadingBlock, PageHeader, ReleaseOnly } from "@/components/shared";
import { useList } from "@/hooks/use-realtime";
import { formatDateTime } from "@/lib/format";
import type { AuditEntry } from "@/lib/types";

function AuditContent() {
  const { base } = useSession();
  const { data, loading } = useList<AuditEntry>(`${base}/audit`, { limitToLast: 200 });
  const rows = [...data].sort((a, b) => b.at - a.at);
  return (
    <>
      <PageHeader title="Auditoria" description="Quem alterou preços, acessos da equipe e excluiu lançamentos. Os registros não podem ser editados nem apagados." />
      {loading ? (
        <LoadingBlock />
      ) : rows.length === 0 ? (
        <EmptyState icon={ScrollText} title="Nenhum registro ainda" description="As alterações importantes passam a aparecer aqui." />
      ) : (
        <div className="grid gap-2">
          {rows.map((row) => (
            <div key={row.id} className="grid gap-0.5 rounded-lg border bg-card px-3 py-2 text-sm">
              <p>
                <strong>{row.userName}</strong> · {row.action}: <strong>{row.target}</strong>
              </p>
              {row.detail && <p className="text-muted-foreground">{row.detail}</p>}
              <p className="text-xs text-muted-foreground">{formatDateTime(row.at)}</p>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

export default function AuditPage() {
  return (
    <ReleaseOnly>
      <AuditContent />
    </ReleaseOnly>
  );
}
