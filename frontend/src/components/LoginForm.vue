<template>
  <div>
    <!-- centered login card container -->
    <q-card flat class="panel q-pa-lg" style="max-width: 460px; margin: 0 auto">
      <q-card-section class="hero text-center q-mb-lg q-py-lg">
        <div class="text-h4 text-bold">Login</div>
      </q-card-section>

      <q-card-section>
        <!-- credential input form with required validation rules -->
        <q-form @submit="onSubmit" class="q-gutter-y-md">
          <q-input v-model="form.email" label="Email / Nickname" outlined rounded dense :rules="[req]" lazy-rules />
          <q-input v-model="form.password" label="Password" type="password" outlined rounded dense :rules="[req]" lazy-rules />
          <div class="text-caption text-grey">Demo: <span><b>jana</b> / <b>1234</b></span>  <p><b>tomas</b> / <b>1234</b></p></div>

          <div class="row flex-center q-mt-lg">
            <q-btn type="submit" label="LOGIN" color="yellow-8" text-color="dark" unelevated no-caps size="lg" :loading="loading" class="full-width text-weight-bold" />
          </div>
        </q-form>
      </q-card-section>
    </q-card>
  </div>
</template>

<script setup lang="ts">
//imports vue reactivity router quasar notifications and chat store
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { Notify } from 'quasar'
import { useChat } from '@/stores/chat'

//initializes router instance store auth actions and required field rule
const router = useRouter()
const { login, requestNotifyPermission } = useChat()
const req = (v: string) => !!v || 'Required'

//stores loading indicator flag and login form credentials
const loading = ref(false)
const form = ref({
  email: '',
  password: '',
})

//handles user login submission asynchronously
//authenticates user displays status notification and redirects on success
async function onSubmit() {
  loading.value = true
  try {
    const r = await login(form.value.email, form.value.password)
    Notify.create({ type: r.ok ? 'positive' : 'negative', message: r.message })
    if (r.ok) {
      //requests browser notification access after successful login
      requestNotifyPermission()
      //navigates to logged in landing view
      void router.push('/landing-logged')
    }
  } finally {
    loading.value = false
  }
}
</script>