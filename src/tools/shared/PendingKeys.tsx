import type {SuiteKey} from "../../lib/crypto/pqc";
import {createContext, useContext, useLayoutEffect, useState, type ReactNode, type RefObject} from "react";

type Secret = SuiteKey | Uint8Array;

function usePendingKeys(guard: RefObject<boolean>) {
    const [keys, setKeys] = useState<Set<Secret>>(() => new Set());
    const active = keys.size > 0;
    useLayoutEffect(() => {
        if (!active) return;
        guard.current = true;
        const warn = (event: BeforeUnloadEvent) => {
            event.preventDefault();
            event.returnValue = true;
        };
        window.addEventListener("beforeunload", warn);
        return () => {
            guard.current = false;
            window.removeEventListener("beforeunload", warn);
        };
    }, [active, guard]);

    return {
        active,
        has: (key: Secret) => keys.has(key),
        track: (key: Secret) => setKeys(previous => new Set(previous).add(key)),
        release: (key: Secret) => setKeys(previous => {
            if (!previous.has(key)) return previous;
            const next = new Set(previous);
            next.delete(key);
            return next;
        }),
        clear: () => setKeys(new Set())
    };
}

const PendingKeys = createContext<ReturnType<typeof usePendingKeys> | null>(null);
export const useKeyStatus = () => useContext(PendingKeys)!;

export function PendingKeyProvider({guard, children}: {guard: RefObject<boolean>; children: ReactNode}) {
    const pending = usePendingKeys(guard);
    return <PendingKeys.Provider value={pending}>{children}</PendingKeys.Provider>;
}
