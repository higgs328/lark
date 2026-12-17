import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import PrimeVue from 'primevue/config'
import { LarkPreset } from '@/theme/lark'
import 'primeicons/primeicons.css'
import '@/assets/main.css'

const app = createApp(App)

app.use(router)

app.use(PrimeVue, {
  theme: {
    preset: LarkPreset,
    options: { darkModeSelector: '[data-theme="dark"]' },
  },
})

app.mount('#app')
