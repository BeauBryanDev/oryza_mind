import { useEffect } from 'react';
import Home from './pages/Home';
import FarmLogin from './pages/FarmLogin';
import FarmWorkspace from './pages/FarmWorkspace';
import FarmPlot from './pages/FarmPlot';
import FarmCycle from './pages/FarmCycle';
import FarmProfile from './pages/FarmProfile';
import FarmProfileEdit from './pages/FarmProfileEdit';
import FarmOffices from './pages/FarmOffices';
import { useAppStore } from './stores/appStore';
import { useHashRoute } from './hooks/useHashRoute';
import { useAuthStore } from './stores/authStore';

const HEALTH_POLL_MS = 30000;

export default function App() {

  const checkHealth = useAppStore((s) => s.checkHealth);
  // The public app is the empty hash; the farmer area lives under #/finca.
  const route = useHashRoute();
  const bootstrap = useAuthStore((s) => s.bootstrap);

  // A returning farmer's session comes back through the refresh cookie; an
  // anonymous visitor just gets a 401 here and nothing else changes.
  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    
    void checkHealth();
    const t = setInterval(() => void checkHealth(), HEALTH_POLL_MS);
    return () => clearInterval(t);
  }, [checkHealth]);

  switch (route.name) {
    case 'login': return <FarmLogin />;
    case 'farm': return <FarmWorkspace />;
    case 'plot': return <FarmPlot id={route.id} />;
    case 'cycle': return <FarmCycle id={route.id} />;
    case 'profile': return <FarmProfile />;
    case 'profileEdit': return <FarmProfileEdit />;
    case 'offices': return <FarmOffices />;
    default: return <Home />;
  }
}
