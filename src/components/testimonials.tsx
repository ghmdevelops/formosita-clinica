"use client";

import { Star } from "lucide-react";
import { useList } from "@/hooks/use-realtime";
import { useClinic } from "@/lib/clinic-context";
import type { PublicReview } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Depoimentos reais (autorizados pelos clientes e publicados pela administracao). Nao aparece enquanto nao houver nenhum. */
export function Testimonials() {
  const { clinicId } = useClinic();
  const { data } = useList<PublicReview>(clinicId ? `publicReviews/${clinicId}` : null);
  const reviews = data.filter((item) => item.rating >= 4).sort((a, b) => b.createdAt - a.createdAt).slice(0, 6);
  if (reviews.length === 0) return null;
  return (
    <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6" aria-labelledby="depoimentos">
      <h2 id="depoimentos" className="font-heading text-3xl font-semibold tracking-tight">
        Quem já passou por aqui
      </h2>
      <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {reviews.map((review) => (
          <li key={review.id} className="grid gap-2 rounded-2xl border bg-card p-5">
            <span className="flex" aria-label={`${review.rating} de 5 estrelas`}>
              {[1, 2, 3, 4, 5].map((star) => (
                <Star key={star} className={cn("size-4", star <= review.rating ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40")} />
              ))}
            </span>
            {review.comment && <p className="text-sm break-words">“{review.comment}”</p>}
            <p className="text-xs break-words text-muted-foreground">
              {review.name} · {review.procedureName}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
