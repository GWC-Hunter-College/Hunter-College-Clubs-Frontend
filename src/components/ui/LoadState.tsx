import { IconAlertTriangle } from "@tabler/icons-react";
import ComingSoonPanel from "./ComingSoonPanel";
import Button from "./Button";
import type { ApiError } from "../../api";

/** Stands in for something that's still on its way. */
export function Loading() {
  return (
    <p role="status" className="text-body-m" style={{ margin: 0, padding: "64px 16px", textAlign: "center", color: "var(--text-muted)" }}>
      Loading&hellip;
    </p>
  );
}

type LoadFailedProps = {
  /** What didn't load, as in "We couldn't load {what}". */
  what: string;
  error: ApiError;
  onRetry: () => void;
};

/** Stands in for something that couldn't be loaded, and says why as far as we know. */
export function LoadFailed({ what, error, onRetry }: LoadFailedProps) {
  if (error.status === 403) {
    return <ComingSoonPanel icon={<IconAlertTriangle size={30} />} title="You can’t see this" text={`${error.message}.`} />;
  }
  return (
    <ComingSoonPanel
      icon={<IconAlertTriangle size={30} />}
      title={`We couldn’t load ${what}`}
      text={error.status === 0 ? "Check your connection, then try again." : "Something went wrong on our side. Please try again in a moment."}
      action={
        <Button variant="outline" size="m" onClick={onRetry}>
          TRY AGAIN
        </Button>
      }
    />
  );
}
