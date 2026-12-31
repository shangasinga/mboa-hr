import { createContext, useContext } from "react";
import { userFor } from "../state/permissions";
import { useStore } from "../state/store";
import { go, useToast } from "../ui/kit";

/** Without Firebase settings the app is a demo, and anyone can look through anyone's eyes. */
export interface Session { demo: boolean; email?: string; uid?: string; admin?: boolean; signOut?: () => void }
export const SessionContext = createContext<Session>({ demo: true });
export const useSession = () => useContext(SessionContext);

/** Demo only: open the app as the person a request is waiting for. */
export function SeeAs({ id }: { id?: string }) {
  const { state, dispatch, org } = useStore();
  const { demo } = useSession();
  const toast = useToast();
  const person = org.get(id);
  if (!demo || !person || person.id === state.user.employeeId || !userFor(person.id, state.users, org)) return null;
  const first = person.name.split(" ")[0];
  return <button className="quiet" title={`Demo only: use the app as ${person.name}`} onClick={() => { dispatch({ type: "switchUser", employeeId: person.id }); go("home"); toast(`You now see the app as ${person.name}`); }}>See as {first}</button>;
}
