"use client";

/**
 * The demo's two finance personas. Their emails are the same actor strings
 * the seed generator stamps on historical transfers, so the dual-approval
 * rule reads one continuous history: the sweep Maya submitted this morning is
 * un-approvable while you *are* Maya, and approvable the moment you switch.
 *
 * Selection persists like the ledger does (skipHydration + manual rehydrate,
 * so the server never touches localStorage); until hydration completes the
 * UI renders the default persona.
 */

import { useEffect } from "react";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export type PersonaId = "controller" | "cfo";

export interface Persona {
  readonly id: PersonaId;
  readonly name: string;
  readonly role: string;
  /** Actor string recorded in the ledger — matches the seed's actors. */
  readonly email: string;
  /** Avatar initials. */
  readonly initials: string;
}

export const PERSONAS: readonly Persona[] = [
  {
    id: "controller",
    name: "Maya Flores",
    role: "Controller",
    email: "maya@meridianrobotics.dev",
    initials: "MF",
  },
  {
    id: "cfo",
    name: "Priya Sharma",
    role: "CFO",
    email: "priya@meridianrobotics.dev",
    initials: "PS",
  },
] as const;

export function personaById(id: PersonaId): Persona {
  return PERSONAS.find((p) => p.id === id)!;
}

/** The persona whose actor string is `email`, if it is one of ours. */
export function personaByEmail(email: string | undefined): Persona | undefined {
  return PERSONAS.find((p) => p.email === email);
}

interface PersonaState {
  readonly personaId: PersonaId;
  setPersona(id: PersonaId): void;
}

export const usePersonaStore = create<PersonaState>()(
  persist(
    (set) => ({
      personaId: "controller",
      setPersona: (personaId) => set({ personaId }),
    }),
    {
      name: "idle-persona",
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
    },
  ),
);

/** The active persona, hydrated from localStorage after mount. */
export function usePersona(): Persona {
  const personaId = usePersonaStore((state) => state.personaId);
  useEffect(() => {
    void usePersonaStore.persist.rehydrate();
  }, []);
  return personaById(personaId);
}
