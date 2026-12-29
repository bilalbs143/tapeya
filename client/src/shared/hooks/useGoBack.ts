import { useNavigate } from 'react-router-dom';

/** Header Back: the previous screen, or `fallback` when this one was opened directly from a link. */
export function useGoBack(fallback: string): () => void {
  const navigate = useNavigate();
  return () => {
    // React Router numbers its entries; `history.length` also counts pages outside the app.
    const { idx } = (window.history.state ?? {}) as { idx?: number };
    if (idx) navigate(-1);
    else navigate(fallback, { replace: true });
  };
}
