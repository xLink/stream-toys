import '../css/app.css';
import './bootstrap';

import { createInertiaApp } from '@inertiajs/vue3';
import { resolvePageComponent } from 'laravel-vite-plugin/inertia-helpers';
import { createApp, h } from 'vue';
import { ZiggyVue } from '../../vendor/tightenco/ziggy';
import emitter from 'tiny-emitter/instance';
import GlobalComponents from './global.js';
import Store from './Stores';
import { library } from '@fortawesome/fontawesome-svg-core';
import { FontAwesomeIcon, FontAwesomeLayers } from '@fortawesome/vue-fontawesome';

import {
  faBars, faBarsStaggered, faRetweet, faFloppyDisk, faArrowsRotate,
  faTrash as fasTrash, 
  faCog as fasCog,
  faExpand as fasExpand,
  faCompress as fasCompress,
  faGhost,
} from '@fortawesome/free-solid-svg-icons';

import {
  faDiscord, 
} from '@fortawesome/free-brands-svg-icons';

library.add(
  faRetweet, faBars, faBarsStaggered, faFloppyDisk, faArrowsRotate, fasTrash, faDiscord, fasCog,
  fasExpand, fasCompress, faGhost
);

const appName = import.meta.env.VITE_APP_NAME || 'Laravel';
const EventBus = {
  $on: (...args) => emitter.on(...args),
  $once: (...args) => emitter.once(...args),
  $off: (...args) => emitter.off(...args),
  $emit: (...args) => emitter.emit(...args)
};

createInertiaApp({
  title: (title) => `${title} - ${appName}`,
  resolve: (name) =>
    resolvePageComponent(
      `./Pages/${name.replace(/^Pages\//, '')}.vue`,
      import.meta.glob(['./Pages/**/*.vue', '!./Pages/Misc/**']),
    ),
  setup({ el, App, props, plugin }) {
    let VueApp = createApp({ render: () => h(App, props) });
    
    VueApp.config.globalProperties.$eventBus = EventBus;
    VueApp
      .use(plugin)
      .use(GlobalComponents)
      .use(Store)
      .use(ZiggyVue)
      .component('fa', FontAwesomeIcon)
      .component('FaLayers', FontAwesomeLayers)
      .mount(el)
    ;


    return VueApp;
  },
  progress: {
    color: '#4B5563',
  },
});
