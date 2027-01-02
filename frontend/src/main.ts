import { createApp } from 'vue'
import { createPinia } from 'pinia'

import '@fontsource/rubik/400.css'
import '@fontsource/rubik/400-italic.css'
import '@fontsource/rubik/700.css'
import '@fontsource/rubik/700-italic.css'

import App from '@/app/App.vue'
import router from '@/app/router/index.ts'

const app = createApp(App)

app.use(createPinia())
app.use(router)

app.mount('#app')
