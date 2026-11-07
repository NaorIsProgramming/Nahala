import type { ReactNode } from "react";

import { HISTORY_LIMIT } from "@/lib/audit/history-limit";
import type { HistoryPart } from "@/lib/audit/present-history";

import type { HistoryActionResult } from "./load-history";

export function HistoryEvents({
  state,
}: {
  state: { status: "loading" } | HistoryActionResult;
}): ReactNode {
  if (state.status === "loading") {
    return <p className="text-base leading-normal text-muted">טוען את ההיסטוריה</p>;
  }
  if (state.status === "signed-out" || state.status === "error") {
    return (
      <p role="alert" className="text-base leading-normal text-foreground">
        {state.message}
      </p>
    );
  }
  if (state.events.length === 0) {
    return <p className="text-base leading-normal text-muted">אין רשומות בהיסטוריה</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      {state.truncated ? (
        <p className="text-base leading-normal text-muted">
          מוצגות{" "}
          <bdi dir="ltr" className="tabular-nums">
            {HISTORY_LIMIT}
          </bdi>{" "}
          הרשומות האחרונות
        </p>
      ) : null}
      <ol className="flex flex-col gap-4">
        {state.events.map((event) => (
          <li
            key={event.id}
            className="flex flex-col gap-1 border-b border-border pb-4 last:border-b-0"
          >
            <p className="text-base font-medium text-foreground">
              <bdi dir="ltr" className="tabular-nums">
                {event.atLabel}
              </bdi>
              {" · "}
              {event.actionLabel}
            </p>
            {event.lines.map((line, index) => (
              <p key={`${event.id}-${index}`} className="text-base leading-normal text-foreground">
                <HistoryLine line={line} />
              </p>
            ))}
          </li>
        ))}
      </ol>
    </div>
  );
}

function HistoryLine({ line }: { line: HistoryPart[] }): ReactNode {
  return line.map((part, index) =>
    part.kind === "ltr" ? (
      <bdi key={index} dir="ltr" className="tabular-nums break-all">
        {part.value}
      </bdi>
    ) : (
      <span key={index}>{part.value}</span>
    ),
  );
}
