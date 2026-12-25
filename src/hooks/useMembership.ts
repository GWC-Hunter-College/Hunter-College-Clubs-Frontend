import useMyClubs from "./useMyClubs";

/** The signed-in visitor's role in one club, or null if they have none. */
export default function useMembership(clubId?: string) {
  const { clubs, ...rest } = useMyClubs();
  return { role: clubs.find((club) => String(club.id) === clubId)?.role ?? null, ...rest };
}
