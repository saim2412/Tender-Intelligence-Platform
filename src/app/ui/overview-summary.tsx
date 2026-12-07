"use client";

import Link from "next/link";
import { useSavedTenders } from "./workspace-data";

export function OverviewSummary() {
  const tenders = useSavedTenders();
  const metrics = [
    { label: "My tenders", count: tenders.length, href: "/tenders", description: "View tender library" },
    { label: "Analyzed documents", count: tenders.filter((tender) => tender.extraction).length, href: "/discovery", description: "Find requirements" },
    { label: "Reviews complete", count: tenders.filter((tender) => tender.reviewComplete).length, href: "/reports", description: "View reports" },
  ];

  return (
    <section className="workspace-metric-grid overview-metrics" aria-label="Tender activity">
      {metrics.map((metric) => (
        <Link key={metric.href} href={metric.href} className="workspace-metric-card">
          <span>{metric.label}</span>
          <strong>{metric.count}</strong>
          <small>{metric.description} <span aria-hidden="true">↗</span></small>
        </Link>
      ))}
    </section>
  );
}

export function RecentTenders() {
  const tenders = useSavedTenders();
  return (
    <section className="recent-tenders">
      <header><h2>Recent tenders</h2><Link href="/tenders" className="quiet-action">View all</Link></header>
      {tenders.length ? (
        <ul>
          {tenders.slice(0, 3).map((tender) => (
            <li key={tender.id}>
              <span title={tender.originalName}>{tender.originalName}</span>
              <small>{tender.reviewComplete ? "Reviewed" : tender.extraction ? "Analyzed" : "Uploaded"}</small>
            </li>
          ))}
        </ul>
      ) : <p>Uploaded documents will appear here.</p>}
    </section>
  );
}
