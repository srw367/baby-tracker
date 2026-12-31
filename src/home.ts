// The entry of the home build (vite.home.config.ts): the app of main.ts, and sync with the home server. Nothing is sent
// before the phone is connected (D-02).
import './ui/styles/tokens.css';
import './ui/styles/base.css';
import './ui/styles/components.css';
import './ui/styles/stats.css';
import './ui/styles/home.css';
import { boot, defaultBootEnv } from './ui/boot';
import { createServerParts } from './ui/server/parts';

void boot({ ...defaultBootEnv(), server: createServerParts });
