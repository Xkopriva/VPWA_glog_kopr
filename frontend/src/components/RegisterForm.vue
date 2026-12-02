<template>
  <div>
    <!-- centered registration card container -->
    <q-card flat class="panel q-pa-lg" style="max-width: 460px; margin: 0 auto">
      <q-card-section class="hero text-center q-mb-lg q-py-lg">
        <div class="text-h4 text-bold">REGISTER</div>
      </q-card-section>

      <q-card-section>
        <!-- account registration form with regex email and length validation -->
        <q-form @submit="onSubmit" class="q-gutter-y-md">
          <q-input v-model="form.nickname" label="Nickname" outlined rounded dense lazy-rules
            :rules="[req, (v: string) => /^\w{2,20}$/.test(v) || 'Letters, digits, _ (2–20)']" />
          <q-input v-model="form.email" label="Email" type="email" outlined rounded dense lazy-rules
            :rules="[req, (v: string) => /.+@.+\..+/.test(v) || 'Invalid email']" />
          <q-input v-model="form.name" label="Name" outlined rounded dense :rules="[req]" lazy-rules />
          <q-input v-model="form.surname" label="Surname" outlined rounded dense :rules="[req]" lazy-rules />
          <q-input v-model="form.password" label="Password" type="password" outlined rounded dense lazy-rules
            :rules="[req, (v: string) => v.length >= 4 || 'At least 4 characters']" />

          <div class="row flex-center q-mt-lg">
            <q-btn type="submit" label="REGISTER" color="yellow-8" text-color="dark" unelevated no-caps size="lg" :loading="loading" class="full-width text-weight-bold" />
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

//initializes router instance store registration action and required field rule
const router = useRouter()
const { register, requestNotifyPermission } = useChat()
const req = (v: string) => !!v || 'Required'

//stores loading indicator flag and registration input fields
const loading = ref(false)
const form = ref({
  nickname: '',
  email: '',
  name: '',
  surname: '',
  password: '',
})

//handles user registration submission asynchronously
//creates new user account displays status notification and redirects on success
async function onSubmit() {
  const f = form.value
  loading.value = true
  try {
    const r = await register({ firstName: f.name, lastName: f.surname, nickName: f.nickname, email: f.email, password: f.password })
    Notify.create({ type: r.ok ? 'positive' : 'negative', message: r.message })
    if (r.ok) {
      //requests browser notification access after successful registration
      requestNotifyPermission()
      //navigates to logged in landing view
      void router.push('/landing-logged')
    }
  } finally {
    loading.value = false
  }
}
</script>