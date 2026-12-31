import './ui/styles/tokens.css';
import './ui/styles/base.css';
import './ui/styles/components.css';
import './ui/styles/stats.css';
import { boot, defaultBootEnv } from './ui/boot';

void boot(defaultBootEnv());
