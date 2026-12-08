"use client";

import { useOwner } from "./OwnerContext";
import OwnerTabs from "./OwnerTabs";

/** The navigation with the signed-in owner's fleet name. */
export default function OwnerNav() {
  const { me } = useOwner();
  return <OwnerTabs fleetName={me?.fleet.name} />;
}
