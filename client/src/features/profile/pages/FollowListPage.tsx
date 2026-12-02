import { FollowListBody } from '../ui/FollowListBody';
import { useFollowList } from '../ui/useFollowList';

export default function FollowListPage() {
  const flow = useFollowList();
  return <FollowListBody flow={flow} />;
}
