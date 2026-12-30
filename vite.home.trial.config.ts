// The app of the TEST copy of the home server (#260): the home build plus the marks of the test build (ADR 0062).
import { defineConfig, mergeConfig } from 'vite';
import { trialMarks } from './trial/marks.ts';
import { homeConfig } from './vite.home.config.ts';

export default defineConfig(() => mergeConfig(homeConfig('dist-home-trial'), { plugins: [trialMarks()] }));
