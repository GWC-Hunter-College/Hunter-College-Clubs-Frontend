import { useMemo, useState } from "react";
import { IconMapPin, IconCalendarEvent, IconChevronDown } from "@tabler/icons-react";
import classes from "./EventsTab.module.css";
import SectionHeader from "../ui/SectionHeader";
import EventRow, { PastEventRow } from "../ui/EventRow";
import { SemesterHeader } from "../ui/Agenda";
import { CountPill } from "../ui/Pills";
import Button from "../ui/Button";
import ComingSoonPanel from "../ui/ComingSoonPanel";
import { downloadIcs } from "../../lib/ics";
import { formatRowWhen, formatTileWhen, semesterKey, semesterLabel, semesterOf } from "../../lib/datetime";
import { Loading, LoadFailed } from "../ui/LoadState";
import type { ApiError } from "../../api";
import type { PastEvents } from "../../hooks/useClubEvents";
import type { Event } from "../../types/events";
import type { Club } from "../../types/club";

type EventsTabProps = {
  club: Club;
  upcoming: { events: Event[]; loading: boolean; error: ApiError | null; reload: () => void };
  past: PastEvents;
  mobile?: boolean;
  canManage: boolean;
  onNewEvent: () => void;
};

export default function EventsTab({ club, upcoming: upcomingLoad, past: pastLoad, mobile, canManage, onNewEvent }: EventsTabProps) {
  const [expanded, setExpanded] = useState(false);
  const upcoming = upcomingLoad.events;
  const past = pastLoad.events;

  const semesterGroups = useMemo(() => {
    const groups: Array<{ key: string; label: string; events: Event[] }> = [];
    const now = new Date();
    for (const event of past) {
      const sem = semesterOf(event.start, event.timezone);
      const key = semesterKey(sem);
      let group = groups.find((g) => g.key === key);
      if (!group) {
        const current = semesterOf(now.toISOString());
        group = { key, label: semesterLabel(sem, key === semesterKey(current)), events: [] };
        groups.push(group);
      }
      group.events.push(event);
    }
    return groups;
  }, [past]);

  const oldest = past[past.length - 1];
  const pastCount = `${past.length}${pastLoad.hasMore ? "+" : ""}`;
  const artSize = mobile ? 76 : 112;

  return (
    <div className={classes.section}>
      <SectionHeader title="Upcoming" countPill={upcomingLoad.loading || upcomingLoad.error ? undefined : <CountPill>{upcoming.length}</CountPill>} />
      {upcomingLoad.loading ? (
        <Loading />
      ) : upcomingLoad.error ? (
        <LoadFailed what="upcoming events" error={upcomingLoad.error} onRetry={upcomingLoad.reload} />
      ) : upcoming.length === 0 ? (
        <ComingSoonPanel
          icon={<IconCalendarEvent size={30} />}
          title="No upcoming events"
          text="This club hasn't posted any upcoming events yet."
          action={
            canManage ? (
              <Button variant="primary" size="m" onClick={onNewEvent}>
                + NEW EVENT
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className={classes.rows}>
          {upcoming.map((event) => (
            <EventRow
              key={event.id}
              to={`/event/${event.id}`}
              locationState={{ origin: "club", clubId: club.id, clubName: club.name }}
              artSrc={event.flyer}
              artAlt={event.altText ?? event.title}
              artClubId={club.id}
              artTitle={event.title}
              artSize={artSize}
              artRadius={mobile ? 8 : 10}
              when={mobile ? formatTileWhen(event.start, event.timezone) : formatRowWhen(event.start, event.end, event.timezone)}
              title={event.title}
              mobile={mobile}
              gap={mobile ? 12 : 20}
              pad={mobile ? 10 : 12}
              meta={
                <span className={classes.meta}>
                  {!mobile && <IconMapPin size={14} aria-hidden="true" />}
                  <span>{event.location}</span>
                </span>
              }
              onCalendar={
                event.status === "cancelled"
                  ? undefined
                  : () => downloadIcs(event, `${window.location.origin}/event/${event.id}`)
              }
            />
          ))}
        </div>
      )}

      {pastLoad.error && <LoadFailed what="past events" error={pastLoad.error} onRetry={pastLoad.reload} />}

      {past.length > 0 && (
        <div className={classes.toggleWrap}>
          <Button variant="outline" size="m" onClick={() => setExpanded((v) => !v)} rightIcon={<IconChevronDown size={16} />}>
            {expanded ? "HIDE PAST EVENTS" : "SHOW PAST EVENTS"}
          </Button>
          {!expanded && (
            <span className={`${classes.toggleCaption} text-caption`}>
              {pastCount} past events
              {/* The oldest event isn't known until every page is loaded. */}
              {!pastLoad.hasMore && <> &middot; since {semesterOf(oldest.start, oldest.timezone).year}</>}
            </span>
          )}
        </div>
      )}

      {expanded && past.length > 0 && (
        <div className={classes.pastHeader}>
          <SectionHeader title="Past events" countPill={<CountPill>{pastCount}</CountPill>} />
          {semesterGroups.map((group) => (
            <div key={group.key} className={classes.semesterGroup}>
              <SemesterHeader label={group.label} />
              {group.events.map((event) => (
                <PastEventRow
                  key={event.id}
                  to={`/event/${event.id}`}
                  locationState={{ origin: "club", clubId: club.id, clubName: club.name, section: "past" }}
                  artSrc={event.flyer}
                  artAlt={event.altText ?? event.title}
                  artClubId={club.id}
                  artTitle={event.title}
                  artSize={artSize}
                  artRadius={mobile ? 8 : 10}
                  date={mobile ? formatTileWhen(event.start, event.timezone) : formatRowWhen(event.start, event.end, event.timezone)}
                  title={event.title}
                  mobile={mobile}
                  gap={mobile ? 12 : 20}
                  pad={mobile ? 10 : 12}
                  photoCount={event.imageCount}
                  meta={
                    <span className={classes.meta}>
                      {!mobile && <IconMapPin size={14} aria-hidden="true" />}
                      <span>{event.location}</span>
                    </span>
                  }
                />
              ))}
            </div>
          ))}
          {pastLoad.moreFailed && <p className={`${classes.loadMoreError} text-caption`}>We couldn&rsquo;t load more events right now. Please try again.</p>}
          <div className={classes.loadMoreRow}>
            {pastLoad.hasMore && (
              <Button variant="outline" size="m" disabled={pastLoad.loadingMore} onClick={pastLoad.loadMore}>
                {/* The next page carries on from the oldest semester shown. */}
                {pastLoad.loadingMore ? "LOADING…" : <>LOAD {semesterGroups[semesterGroups.length - 1].label.split(" · ")[0]} AND EARLIER &darr;</>}
              </Button>
            )}
            <Button variant="ghost" size="s" onClick={() => setExpanded(false)}>
              HIDE PAST EVENTS &uarr;
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
