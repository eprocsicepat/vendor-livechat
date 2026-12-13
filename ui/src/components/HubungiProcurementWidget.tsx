// Compatibility for legacy pages that still import the floating contact widget.
// The portal shell now owns the only companion. Live Chat stays in navigation.
export default function HubungiProcurementWidget(_props: {
  mode?: 'public' | 'portal';
  onOpenLiveChat: () => void;
}) {
  return null;
}
