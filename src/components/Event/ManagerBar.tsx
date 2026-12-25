import classes from "./ManagerBar.module.css";
import Button from "../ui/Button";

type ManagerBarProps = {
  eventId: number;
  clubName: string;
  isOwner: boolean;
  /** Only events that haven't ended or been cancelled can be cancelled. */
  upcoming: boolean;
  onCancelRequest: () => void;
  mobile?: boolean;
};

export default function ManagerBar({ eventId, clubName, isOwner, upcoming, onCancelRequest, mobile }: ManagerBarProps) {
  return (
    <div className={classes.bar}>
      <span className={`${classes.label} text-meta-mono-caps`}>
        {mobile ? (
          "YOU MANAGE THIS EVENT"
        ) : (
          <>
            <span className={classes.dot} aria-hidden="true" />
            {isOwner ? `YOU OWN ${clubName.toUpperCase()}` : `YOU’RE ON THE E-BOARD OF ${clubName.toUpperCase()}`}
          </>
        )}
      </span>
      <span className={classes.actions}>
        <Button variant="outline" size="s" to={`/event/${eventId}/edit`}>
          {mobile ? "EDIT" : "EDIT EVENT"}
        </Button>
        {upcoming && (
          <Button variant="danger" size="s" onClick={onCancelRequest} aria-label="Cancel event">
            {mobile ? "CANCEL" : "CANCEL EVENT"}
          </Button>
        )}
      </span>
    </div>
  );
}
