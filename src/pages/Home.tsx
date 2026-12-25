import { useMediaQuery } from "@mantine/hooks";
import { useMemo } from "react";
import AppShell from "../components/shell/AppShell";
import PageContainer from "../components/ui/PageContainer";
import SectionHeader from "../components/ui/SectionHeader";
import EventTile from "../components/ui/EventTile";
import Button from "../components/ui/Button";
import { Loading, LoadFailed } from "../components/ui/LoadState";
import Hero from "../components/Home/Hero";
import useEvents from "../hooks/useEvents";
import classes from "./Home.module.css";

export default function Home() {
  const isDesktop = useMediaQuery("(min-width: 1024px)", true, { getInitialValueInEffect: false });
  const { events, loading, error, reload } = useEvents();

  const upcoming = useMemo(() => events.filter((event) => event.status !== "cancelled"), [events]);

  const tileLimit = isDesktop ? 16 : 8;
  const tiles = upcoming.slice(0, tileLimit);

  return (
    <AppShell>
      <PageContainer>
        <div className={classes.page}>
          <Hero events={upcoming} mobile={!isDesktop} />

          <section>
            <SectionHeader
              title="Upcoming Events"
              action={
                <Button to="/events" variant="ghost" size={isDesktop ? "m" : "s"}>
                  {isDesktop ? "SEE AS A LIST →" : "LIST →"}
                </Button>
              }
            />
            {loading ? (
              <Loading />
            ) : error ? (
              <LoadFailed what="events" error={error} onRetry={reload} />
            ) : tiles.length === 0 ? (
              <p className={`${classes.empty} text-body-m`}>No upcoming events yet.</p>
            ) : (
              <div className={classes.grid}>
                {tiles.map((event) => (
                  <EventTile key={event.id} event={event} club={event.owner} mobile={!isDesktop} />
                ))}
              </div>
            )}
            {!isDesktop && upcoming.length > tileLimit && (
              <div className={classes.seeAll}>
                <Button to="/events" variant="outline" size="m">
                  SEE ALL {upcoming.length} EVENTS
                </Button>
              </div>
            )}
          </section>
        </div>
      </PageContainer>
    </AppShell>
  );
}
