import type { PhantomBridge } from '../preload/index';

declare global {
  interface Window {
    phantom: PhantomBridge;
  }
}
