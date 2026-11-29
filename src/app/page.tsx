import { Welcome } from "./(auth)/Welcome";

// "/" : signed-in users are sent to /driver or /owner; everyone else sees the welcome flow.
export default function Home() {
  return <Welcome />;
}
