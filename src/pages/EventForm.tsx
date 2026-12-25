import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useMediaQuery } from "@mantine/hooks";
import { IconCalendar, IconClock, IconMapPin, IconLink, IconPhotoPlus, IconUsers } from "@tabler/icons-react";
import AppShell from "../components/shell/AppShell";
import PageContainer from "../components/ui/PageContainer";
import PageHeader from "../components/ui/PageHeader";
import Breadcrumb from "../components/ui/Breadcrumb";
import Button from "../components/ui/Button";
import ClubLogo from "../components/ui/ClubLogo";
import EventArt from "../components/ui/EventArt";
import { Field, TextareaField, Dropzone, LockedOptionRow } from "../components/ui/Inputs";
import ComingSoonPanel from "../components/ui/ComingSoonPanel";
import { Loading, LoadFailed } from "../components/ui/LoadState";
import Gate from "../components/ui/Gate";
import { useHideMobileTabBar, useMobileDetailHeader } from "../components/shell/useShell";
import useClub from "../hooks/useClub";
import useMembership from "../hooks/useMembership";
import useApi from "../hooks/useApi";
import useLoad from "../hooks/useLoad";
import { toApiError, type EventChanges } from "../api";
import { actionError } from "../api/messages";
import type { Event, Host } from "../types/events";
import { useAuthInfo } from "../types/auth";
import { formatDayColumn, formatTimeRange } from "../lib/datetime";
import { utcIsoToWallTime, wallTimeToUtcIso } from "../lib/timezone";
import classes from "./EventForm.module.css";

function shortDateBadge(date: string) {
  if (!date) return "";
  const d = new Date(`${date}T00:00:00`);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.toLocaleString("en-US", { month: "short" }).toUpperCase()} ${d.getDate()}`;
}

/** Which button was pressed: SAVE DRAFT, POST EVENT or SAVE CHANGES. */
type Action = "draft" | "posted" | "changes";

const TWO_HOURS = 2 * 3_600_000;

/** The form's fields for what the API can find wrong with a request. */
const API_FIELDS: Record<string, string> = {
  "event.title": "title",
  "event.startDate": "startDate",
  "event.endDate": "endDate",
  "event.location": "location",
  "event.rsvpLink": "rsvpLink",
};

/**
 * New events (/club/:clubId/event/new), drafts picked up again (the same with ?draft=), and
 * edits (/event/:eventId/edit). This part decides who gets to see the form.
 */
export default function EventForm() {
  const params = useParams<{ clubId: string; eventId: string }>();
  const [searchParams] = useSearchParams();
  const eventId = params.eventId ?? searchParams.get("draft");
  const auth = useAuthInfo();
  const api = useApi();

  // An event that exists says who hosts it, and the API checks that the visitor manages it.
  const loadEvent = useCallback(() => api.getManagedEvent(eventId!), [api, eventId]);
  const existing = useLoad(auth.signedIn && eventId ? loadEvent : null);
  const newFor = useClub(eventId ? undefined : params.clubId);
  const membership = useMembership(params.clubId);
  const reads = eventId ? [existing] : [newFor, membership];
  const failed = reads.find((read) => read.error);

  const isDraft = existing.data?.status === "draft";
  const editing = params.eventId !== undefined && !isDraft;
  useMobileDetailHeader(editing ? "Edit event" : "New event", editing ? `/event/${eventId}` : "/event/create");
  useHideMobileTabBar(true);

  const panel = (title: string, text: string) => (
    <ComingSoonPanel
      icon={<IconUsers size={30} />}
      title={title}
      text={text}
      action={
        <Button to={eventId ? "/events" : "/event/create"} variant="ghost" size="m">
          {eventId ? <>BROWSE EVENTS &rarr;</> : "CHOOSE A DIFFERENT CLUB"}
        </Button>
      }
    />
  );

  if (!auth.loading && (!auth.signedIn || reads.some((read) => read.error?.status === 401))) {
    return (
      <AppShell>
        <PageContainer>
          <Gate
            icon={<IconCalendar size={32} />}
            title="Sign in to create a club or an event"
            pitch="Start a club, or post an event for a club you manage. You’ll need to sign in first so we know who’s hosting."
            preview={<div />}
          />
        </PageContainer>
      </AppShell>
    );
  }

  // An event can outlive the club that owned it, and then only its co-hosts are left.
  const host = eventId ? (existing.data?.owner ?? existing.data?.associates[0]) : newFor.club;
  const status = failed?.error?.status;
  const canManage = eventId ? status !== 403 : membership.role === "eboard" || membership.role === "owner";
  let instead = null;
  if (status === 400 || status === 404) {
    instead = eventId
      ? panel("We couldn’t find that event", "It may have been deleted, or the link may be wrong.")
      : panel("We couldn’t find that club", "The link may be wrong.");
  } else if (eventId && status === 403) {
    instead = panel("You don’t manage this event", "Only the owners and e-board of its clubs can change it.");
  } else if (failed?.error) {
    instead = <LoadFailed what={eventId ? "this event" : "this club"} error={failed.error} onRetry={failed.reload} />;
  } else if (auth.loading || reads.some((read) => read.loading)) {
    instead = <Loading />;
  } else if (!canManage) {
    instead = panel("You don’t manage this club", "Only a club's owner or e-board can post events for it.");
  }

  if (instead) {
    return (
      <AppShell>
        <PageContainer detail>{instead}</PageContainer>
      </AppShell>
    );
  }
  // The key gives each event a form of its own, instead of one that remembers the last.
  return <Form key={eventId ?? `new-${params.clubId}`} event={existing.data ?? undefined} club={host ?? undefined} />;
}

/** `loaded` is the event being changed, or undefined for a new one. */
function Form({ event: loaded, club }: { event?: Event; club?: Host }) {
  const isDesktop = useMediaQuery("(min-width: 1024px)", true, { getInitialValueInEffect: false });
  const navigate = useNavigate();
  const api = useApi();
  // What's saved so far. A flyer that fails to upload leaves the form open on an event that exists by
  // then, and trying again must not make another.
  const [event, setEvent] = useState(loaded);
  const editing = event !== undefined && event.status !== "draft";

  // Typed times are the event's own wall-clock times (New York for a new one, since the form has no
  // time zone field), not the browser's. Otherwise the preview and the posted event could differ.
  const timezone = event?.timezone;
  const saved = {
    start: event ? utcIsoToWallTime(event.start, timezone) : { date: "", time: "" },
    end: event ? utcIsoToWallTime(event.end, timezone) : { date: "", time: "" },
  };

  const [title, setTitle] = useState(event?.title ?? "");
  const [startDate, setStartDate] = useState(saved.start.date);
  const [startTime, setStartTime] = useState(saved.start.time);
  const [endDate, setEndDate] = useState(saved.end.date);
  const [endTime, setEndTime] = useState(saved.end.time);
  const [location, setLocation] = useState(event?.location ?? "");
  const [flyerFile, setFlyerFile] = useState<File | null>(null);
  const [flyerPreviewUrl, setFlyerPreviewUrl] = useState<string | null>(null);
  const [altText, setAltText] = useState(event?.altText ?? "");
  const [description, setDescription] = useState(event?.description ?? "");
  const [rsvpLink, setRsvpLink] = useState(event?.rsvpLink ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState<Action | null>(null);

  useEffect(() => {
    if (!flyerFile) {
      setFlyerPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(flyerFile);
    setFlyerPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [flyerFile]);

  const changeStartDate = (date: string) => {
    // An event that ends the day it starts still does after it moves to another day.
    if (endDate && endDate === startDate) setEndDate(date);
    setStartDate(date);
  };

  const startIso = startDate && startTime ? wallTimeToUtcIso(startDate, startTime, timezone) : null;
  const typedEndIso = endTime && (endDate || startDate) ? wallTimeToUtcIso(endDate || startDate, endTime, timezone) : null;
  // With no end, an event lasts two hours.
  const endIso = typedEndIso ?? (startIso && new Date(+new Date(startIso) + TWO_HOURS).toISOString());

  const previewWhen =
    startIso && endIso
      ? `${formatDayColumn(startIso, timezone).weekday} · ${formatTimeRange(startIso, endIso, timezone)}`
      : "WED · 5:00 – 7:00 PM";

  function findErrors(action: Action) {
    const found: Record<string, string> = {};
    if (!title.trim()) found.title = "Add a title for this event.";
    if (!startDate) found.startDate = "Pick a start date.";
    if (!startTime) found.startTime = "Pick a start time.";
    if (endDate && !endTime && endDate !== startDate) found.endTime = "Pick an end time.";
    if (startIso && typedEndIso && typedEndIso <= startIso) found.endDate = "The end has to be after the start.";
    if (action !== "draft" && !location.trim()) found.location = "Add a location.";
    return found;
  }

  /** Only what the visitor changed, so it doesn't undo what someone else saved in the meantime. */
  function changesTo(before: Event, startIso: string, endIso: string): EventChanges {
    const datesChanged =
      startDate !== saved.start.date || startTime !== saved.start.time || endDate !== saved.end.date || endTime !== saved.end.time;
    return {
      event: {
        ...(title.trim() !== before.title && { title: title.trim() }),
        ...(location.trim() !== before.location && { location: location.trim() }),
        ...(rsvpLink.trim() !== (before.rsvpLink ?? "") && { rsvpLink: rsvpLink.trim() }),
        ...(datesChanged && { startDate: startIso, endDate: endIso }),
      },
      ...(description.trim() !== (before.description ?? "").trim() && { description: description.trim() }),
    };
  }

  async function submit(action: Action) {
    const found = findErrors(action);
    setErrors(found);
    if (Object.keys(found).length > 0 || !startIso || !endIso || !club) return;

    setSubmitting(action);
    let savedEvent = event;
    try {
      if (event) {
        savedEvent = await api.updateEvent(event.id, { ...changesTo(event, startIso, endIso), ...(action === "posted" && { status: "posted" }) });
      } else {
        const body = { title: title.trim(), location: location.trim(), rsvpLink: rsvpLink.trim(), startDate: startIso, endDate: endIso };
        const status = action === "posted" ? "posted" : "draft";
        const { eventId } = await api.createEvent(club.id, { event: body, description: description.trim(), status });
        savedEvent = {
          id: eventId, title: body.title, location: body.location, rsvpLink: body.rsvpLink, description: description.trim(),
          start: startIso, end: endIso, timezone: "America/New_York", status, images: [], imageCount: 0, owner: club, associates: [],
        };
      }
    } catch (e) {
      const refused: Record<string, string> = {};
      for (const { field, message } of toApiError(e).fields) {
        if (API_FIELDS[field]) refused[API_FIELDS[field]] = `This ${message}.`;
        else refused.submit = `The ${field} ${message}.`;
      }
      setErrors(Object.keys(refused).length > 0 ? refused : { submit: actionError(e, "save this event") });
      setSubmitting(null);
      return;
    }

    try {
      if (flyerFile) await api.uploadFlyer(club.id, savedEvent.id, flyerFile, altText.trim());
      navigate(action === "draft" ? "/event/create" : `/event/${savedEvent.id}`);
    } catch (e) {
      setEvent(savedEvent);
      setErrors({ submit: `Your event is saved, but its flyer isn’t. ${actionError(e, "upload the flyer")}` });
      setSubmitting(null);
    }
  }

  const saveButtons = (size: "m" | "l") =>
    editing ? (
      <Button variant="primary" size={size} disabled={submitting !== null} onClick={() => submit("changes")}>
        SAVE CHANGES
      </Button>
    ) : (
      <>
        <Button variant="outline" size="m" disabled={submitting !== null} onClick={() => submit("draft")}>
          SAVE DRAFT
        </Button>
        <Button variant="primary" size={size} disabled={submitting !== null} onClick={() => submit("posted")}>
          POST EVENT
        </Button>
      </>
    );

  return (
    <AppShell>
      <PageContainer detail>
        <div className={classes.page}>
          {isDesktop && (
            <Breadcrumb
              segments={editing ? ["EVENTS", event.title.toUpperCase(), "EDIT"] : ["CREATE", "NEW EVENT", (club?.name ?? "").toUpperCase()]}
              to={editing ? `/event/${event.id}` : "/event/create"}
            />
          )}
          <PageHeader eyebrow={editing ? "EVENTS" : "CREATE"} title={editing ? "EDIT EVENT" : "NEW EVENT"} />

          <div className={classes.row}>
            <div className={classes.formCol}>
              <div className={classes.card}>
                <h2 className={`${classes.cardTitle} text-heading-m`}>Basics</h2>
                {club && (
                  <div className={classes.hostedBy}>
                    <ClubLogo clubId={club.id} name={club.name} logo={club.logo} size={32} />
                    <span className={classes.hostedByText}>
                      <span className={`${classes.hostedByEyebrow} text-meta-mono-caps`}>HOSTED BY</span>
                      <span className={`${classes.hostedByName} text-body-m-strong`}>{club.name}</span>
                    </span>
                    {/* An event that exists can't move to another club. */}
                    {!event && (
                      <Button to="/event/create" variant="ghost" size="s">
                        CHANGE
                      </Button>
                    )}
                  </div>
                )}
                <Field id="event-title" label="Event title" required value={title} onChange={(e) => setTitle(e.currentTarget.value)} errorText={errors.title} />
              </div>

              <div className={classes.card}>
                <h2 className={`${classes.cardTitle} text-heading-m`}>When &amp; where</h2>
                <div className={classes.fieldRow}>
                  <Field id="start-date" label="Starts" required type="date" icon={<IconCalendar size={18} />} value={startDate} onChange={(e) => changeStartDate(e.currentTarget.value)} errorText={errors.startDate} />
                  <Field id="start-time" label="Start time" required type="time" icon={<IconClock size={18} />} value={startTime} onChange={(e) => setStartTime(e.currentTarget.value)} errorText={errors.startTime} />
                </div>
                <div className={classes.fieldRow}>
                  <Field id="end-date" label="Ends" type="date" icon={<IconCalendar size={18} />} value={endDate} onChange={(e) => setEndDate(e.currentTarget.value)} errorText={errors.endDate} />
                  <Field id="end-time" label="End time" type="time" icon={<IconClock size={18} />} value={endTime} onChange={(e) => setEndTime(e.currentTarget.value)} errorText={errors.endTime} />
                </div>
                <Field id="location" label="Location" required icon={<IconMapPin size={18} />} value={location} onChange={(e) => setLocation(e.currentTarget.value)} errorText={errors.location} />
              </div>

              <div className={classes.card}>
                <h2 className={`${classes.cardTitle} text-heading-m`}>Flyer</h2>
                <Dropzone
                  label="Event flyer"
                  prompt="Drop a file here, or click to upload"
                  help={event?.flyer ? "Replaces the current flyer. PNG or JPG. Square works best." : "PNG or JPG. Square works best. You can post without one."}
                  file={flyerFile}
                  onChange={setFlyerFile}
                />
                <Field
                  id="alt-text"
                  label="Alt text"
                  value={altText}
                  onChange={(e) => setAltText(e.currentTarget.value)}
                  // The API only takes alt text together with a flyer.
                  disabled={!flyerFile}
                  maxLength={1000}
                  helperText={`Describes the flyer for people using screen readers.${flyerFile ? "" : event?.flyer ? " To change it, upload the flyer again." : " Add a flyer first."}`}
                />
              </div>

              <div className={classes.card}>
                <h2 className={`${classes.cardTitle} text-heading-m`}>More options</h2>
                <div className={classes.lockedOptions}>
                  <LockedOptionRow icon={<IconPhotoPlus size={20} />} title="More photos for this event" sub="Add extra images beyond the flyer" />
                  <LockedOptionRow icon={<IconUsers size={20} />} title="Co-hosting clubs" sub="List other clubs as associates" secondary />
                </div>
              </div>

              <div className={classes.card}>
                <h2 className={`${classes.cardTitle} text-heading-m`}>Details</h2>
                <TextareaField id="description" label="Description" value={description} onChange={(e) => setDescription(e.currentTarget.value)} />
                <Field
                  id="rsvp-link"
                  label="RSVP link (optional)"
                  icon={<IconLink size={18} />}
                  placeholder="https://forms.gle/…"
                  value={rsvpLink}
                  onChange={(e) => setRsvpLink(e.currentTarget.value)}
                  errorText={errors.rsvpLink}
                />
              </div>

              {errors.submit && (
                <p role="alert" className="text-caption" style={{ color: "var(--state-danger-soft)" }}>
                  {errors.submit}
                </p>
              )}

              {isDesktop && (
                <div className={classes.actionBar}>
                  <Button variant="ghost" size="m" onClick={() => navigate(-1)}>
                    CANCEL
                  </Button>
                  {saveButtons("l")}
                </div>
              )}
            </div>

            {isDesktop && (
              <div className={classes.previewCol}>
                <p className={`${classes.previewEyebrow} text-meta-mono-caps`}>LIVE PREVIEW</p>
                <div className={classes.previewCard}>
                  <div className={classes.previewArt}>
                    <EventArt src={flyerPreviewUrl ?? event?.flyer} alt={title || "Event flyer"} size="100%" radius={0} clubId={club?.id ?? 0} title={title || "New event"} />
                    {startDate && <span className={`${classes.dateBadge} text-meta-mono-caps`}>{shortDateBadge(startDate)}</span>}
                    <span className={classes.previewLogo}>
                      <ClubLogo clubId={club?.id ?? 0} name={club?.name ?? "Hunter CS"} logo={club?.logo} size={40} />
                    </span>
                  </div>
                  <h3 className={`${classes.previewTitle} text-heading-m`}>{title || "Your event title"}</h3>
                  <p className={`${classes.previewWhen} text-meta-mono`}>{previewWhen}</p>
                  <p className={`${classes.previewPlace} text-caption`}>{location || "Location"}</p>
                </div>

                <p className={`${classes.previewRowEyebrow} text-meta-mono-caps`}>ON THE HOME LIST</p>
                <div className={classes.previewRow}>
                  <EventArt src={flyerPreviewUrl ?? event?.flyer} alt="" size={56} radius={10} clubId={club?.id ?? 0} title={title || "New event"} />
                  <span className={classes.previewRowText}>
                    <p className="text-meta-mono-caps" style={{ color: "var(--brand-primary)" }}>
                      {previewWhen}
                    </p>
                    <p className="text-body-m-strong">{title || "Your event title"}</p>
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      </PageContainer>

      {!isDesktop && (
        <div className={classes.actionBar}>
          {saveButtons("m")}
        </div>
      )}
    </AppShell>
  );
}
