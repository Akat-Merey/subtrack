import { useQueryClient } from "@tanstack/react-query";

/** Everything that shows pass data should refresh after a sale or a freeze. */
export function useRefreshPasses() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all(
      ["client", "clients", "passes", "dashboard", "checkin-clients", "pass-types"].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
    );
}
