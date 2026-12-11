import styles from "./page-fallback.module.css";

/** 各サブ画面の読み込み中（Suspense fallback）に共通で出す骨組み */
export function PageFallback() {
  return (
    <div className={styles.root} role="status" aria-busy="true">
      <span className="visually-hidden">読み込み中</span>
      <span className={styles.title} aria-hidden="true" />
      <span className={`${styles.bar} ${styles.barShort}`} aria-hidden="true" />
      <span className={styles.bar} aria-hidden="true" />
      <span className={styles.bar} aria-hidden="true" />
    </div>
  );
}
