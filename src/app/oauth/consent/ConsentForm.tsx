"use client";

import { useState, useTransition } from "react";
import { approveConsentAction, denyConsentAction } from "./actions";
import styles from "./consent.module.css";

type Props = {
  authorizationId: string;
};

export function ConsentForm({ authorizationId }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<"approve" | "deny" | null>(null);
  const [isPending, startTransition] = useTransition();

  function submit(kind: "approve" | "deny") {
    setError(null);
    setPendingAction(kind);
    startTransition(async () => {
      const res =
        kind === "approve"
          ? await approveConsentAction(authorizationId)
          : await denyConsentAction(authorizationId);
      if (res?.error) {
        setError(res.error);
        setPendingAction(null);
      }
    });
  }

  return (
    <div className={styles.actionsWrap}>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      <div className={styles.actions}>
        <button
          type="button"
          className={styles.approve}
          disabled={isPending}
          onClick={() => submit("approve")}
        >
          {isPending && pendingAction === "approve" ? "処理中…" : "許可する"}
        </button>
        <button
          type="button"
          className={styles.deny}
          disabled={isPending}
          onClick={() => submit("deny")}
        >
          {isPending && pendingAction === "deny" ? "処理中…" : "許可しない"}
        </button>
      </div>
    </div>
  );
}
