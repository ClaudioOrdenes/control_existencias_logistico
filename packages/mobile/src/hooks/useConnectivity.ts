import { useState, useEffect } from 'react';

/**
 * Hook para detectar el estado de conectividad del dispositivo.
 * Fundamental para el soporte de modo offline (Requirement 12.1).
 */
export function useConnectivity() {
  const [isOnline, setIsOnline] = useState(true);
  const [lastOnlineAt, setLastOnlineAt] = useState<number>(Date.now());

  useEffect(() => {
    // TODO: Integrar con NetInfo de @react-native-community/netinfo
    // para detección real de conectividad
    const checkConnectivity = async () => {
      try {
        const response = await fetch('https://clients3.google.com/generate_204', {
          method: 'HEAD',
        });
        const online = response.status === 204;
        setIsOnline(online);
        if (online) setLastOnlineAt(Date.now());
      } catch {
        setIsOnline(false);
      }
    };

    const interval = setInterval(checkConnectivity, 30000);
    checkConnectivity();

    return () => clearInterval(interval);
  }, []);

  return { isOnline, lastOnlineAt };
}
