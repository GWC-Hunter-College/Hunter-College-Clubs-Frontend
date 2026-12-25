import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useMediaQuery } from "@mantine/hooks";
import AppShell from "../components/shell/AppShell";
import PageContainer from "../components/ui/PageContainer";
import Breadcrumb from "../components/ui/Breadcrumb";
import Button from "../components/ui/Button";
import ComingSoonPanel from "../components/ui/ComingSoonPanel";
import { Loading, LoadFailed } from "../components/ui/LoadState";
import ConfirmModal from "../components/ui/ConfirmModal";
import ClubHeader from "../components/Club/ClubHeader";
import Tabs, { type ClubTab } from "../components/Club/Tabs";
import EventsTab from "../components/Club/EventsTab";
import BoardTab from "../components/Club/BoardTab";
import ManageTab from "../components/Club/ManageTab";
import { useMobileDetailHeader, useNavOverride } from "../components/shell/useShell";
import useClub from "../hooks/useClub";
import useMembership from "../hooks/useMembership";
import { usePastClubEvents, useUpcomingClubEvents } from "../hooks/useClubEvents";
import useDrafts from "../hooks/useDrafts";
import useApi from "../hooks/useApi";
import { actionError, ignoreStatus } from "../api/messages";
import { useAuthInfo } from "../types/auth";
import { copyToClipboard, nativeShare, canNativeShare } from "../lib/share";
import { IconBell } from "@tabler/icons-react";
import classes from "./Club.module.css";

export default function Club() {
  const { clubId } = useParams<{ clubId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation() as { state?: { origin?: string } };
  const navigate = useNavigate();
  const isDesktop = useMediaQuery("(min-width: 1024px)", true, { getInitialValueInEffect: false });
  const auth = useAuthInfo();
  const api = useApi();

  const { club, error: clubError, notFound, reload: reloadClub } = useClub(clubId);
  const { role, loading: roleLoading, error: roleError, reload: refreshMembership } = useMembership(clubId);
  // A session that ended on the server counts as signed out, whatever the browser thinks.
  const signedIn = auth.signedIn && roleError?.status !== 401;
  const upcoming = useUpcomingClubEvents(clubId);
  const past = usePastClubEvents(clubId);
  const canManage = role === "eboard" || role === "owner";
  const draftsLoad = useDrafts(club && canManage ? [club.id] : []);
  const { drafts } = draftsLoad;

  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const tabParam = searchParams.get("tab");
  const activeTab: ClubTab = tabParam === "board" || tabParam === "announcements" || tabParam === "manage" ? tabParam : "events";

  const origin = location.state?.origin === "my-clubs" ? "my-clubs" : "clubs";

  useEffect(() => {
    document.title = club ? `${club.name} · Hunter CS` : "Club · Hunter CS";
  }, [club]);

  useNavOverride(role ? "my-clubs" : "clubs");

  const handleShare = useCallback(() => {
    if (!club) return;
    const url = `${window.location.origin}/club/${club.id}`;
    if (canNativeShare()) void nativeShare({ title: club.name, url });
    else void copyToClipboard(url);
  }, [club]);

  useMobileDetailHeader(club?.name ?? "Club", origin === "my-clubs" ? "/my-clubs" : "/clubs", club ? handleShare : undefined);

  const manageRows = useMemo(
    () => [...drafts, ...upcoming.events.filter((e) => e.status !== "cancelled")],
    [drafts, upcoming.events],
  );

  const setTab = (tab: ClubTab) => {
    if (tab === "events") searchParams.delete("tab");
    else searchParams.set("tab", tab);
    setSearchParams(searchParams, { replace: true });
  };

  const goNewEvent = () => navigate(`/club/${clubId}/event/new`);

  const handleJoin = async () => {
    if (!club) return;
    if (!signedIn) {
      auth.signIn();
      return;
    }
    setJoining(true);
    setError(null);
    try {
      // 409 means they're already in, perhaps from another tab. The refresh will show it.
      await api.joinClub(club.id).catch(ignoreStatus(409));
      await Promise.all([refreshMembership(), reloadClub()]);
    } catch (e) {
      setError(actionError(e, "join this club"));
    } finally {
      setJoining(false);
    }
  };

  const handleLeave = async () => {
    if (!club) return;
    setLeaving(true);
    setError(null);
    try {
      // 404 means they're already out.
      await api.leaveClub(club.id).catch(ignoreStatus(404));
      await Promise.all([refreshMembership(), reloadClub()]);
    } catch (e) {
      setError(actionError(e, "leave this club"));
    } finally {
      setLeaving(false);
      setLeaveOpen(false); // the error, if any, is on the page behind it
    }
  };

  if (notFound) {
    return (
      <AppShell>
        <PageContainer>
          <div className={classes.notFound}>
            <p className="text-body-l">We couldn&rsquo;t find that club.</p>
            <Button to="/clubs" variant="ghost" size="m">
              BROWSE CLUBS &rarr;
            </Button>
          </div>
        </PageContainer>
      </AppShell>
    );
  }

  if (!club) {
    return (
      <AppShell>
        <PageContainer detail>
          {clubError ? <LoadFailed what="this club" error={clubError} onRetry={reloadClub} /> : <Loading />}
        </PageContainer>
      </AppShell>
    );
  }

  const countOf = (list: { events: unknown[]; loading: boolean; error: unknown }) => (list.loading || list.error ? "–" : list.events.length);

  return (
    <AppShell>
      <PageContainer detail>
        <div className={classes.page}>
          {isDesktop && <Breadcrumb segments={[origin === "my-clubs" ? "MY CLUBS" : "CLUBS", club.name.toUpperCase()]} to={origin === "my-clubs" ? "/my-clubs" : "/clubs"} />}
          {error && <p role="alert" className={`${classes.error} text-caption`}>{error}</p>}
          {roleError && signedIn && (
            <p role="alert" className={`${classes.error} text-caption`}>
              We couldn&rsquo;t check your membership of this club.{" "}
              <Button variant="ghost" size="s" onClick={refreshMembership}>
                TRY AGAIN
              </Button>
            </p>
          )}
          <ClubHeader
            club={club}
            role={role}
            signedIn={signedIn}
            roleLoading={roleLoading || (signedIn && roleError !== null)}
            joining={joining}
            canManage={canManage}
            upcomingCount={countOf(upcoming)}
            pastCount={`${countOf(past)}${past.hasMore ? "+" : ""}`}
            mobile={!isDesktop}
            onJoin={handleJoin}
            onShare={handleShare}
            onLeaveRequest={() => setLeaveOpen(true)}
            onNewEvent={goNewEvent}
          />
          <Tabs active={activeTab} onChange={setTab} showManage={canManage} mobile={!isDesktop} />

          {activeTab === "events" && (
            <EventsTab club={club} upcoming={upcoming} past={past} mobile={!isDesktop} canManage={canManage} onNewEvent={goNewEvent} />
          )}
          {activeTab === "board" && <BoardTab />}
          {activeTab === "announcements" && (
            <ComingSoonPanel
              icon={<IconBell size={32} />}
              title="Announcements are coming soon"
              text="This feature isn’t available yet. Later, the e-board will be able to post updates here."
              tone="surface"
            />
          )}
          {activeTab === "manage" && canManage && (
            <ManageTab
              club={club}
              events={manageRows}
              loading={draftsLoad.loading || upcoming.loading}
              error={draftsLoad.error ?? upcoming.error}
              onRetry={() => {
                if (draftsLoad.error) void draftsLoad.reload();
                if (upcoming.error) void upcoming.reload();
              }}
              onNewEvent={goNewEvent}
            />
          )}
        </div>
      </PageContainer>

      <ConfirmModal
        opened={leaveOpen}
        onClose={() => setLeaveOpen(false)}
        title={`Leave ${club.name}?`}
        body="You can rejoin any time. Owners and e-board access won’t be preserved if you leave and rejoin."
        confirmLabel="LEAVE CLUB"
        onConfirm={handleLeave}
        confirming={leaving}
      />
    </AppShell>
  );
}
