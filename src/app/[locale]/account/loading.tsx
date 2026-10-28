import { PageHeaderSkeleton } from "@/components/ui/Skeleton";

/** Shown the moment the link is clicked: this page waits on the account lookup. */
export default function Loading() {
  return (
    <div className="py-8">
      <PageHeaderSkeleton />
    </div>
  );
}
