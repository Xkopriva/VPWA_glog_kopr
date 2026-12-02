<template>
  <!-- responsive grid layout displaying login and registration cards side by side on medium and larger screens -->
  <q-page class="row flex-center q-pa-md q-col-gutter-lg">
    <LoginForm class="col-12 col-md-5" />
    <RegisterForm class="col-12 col-md-5" />
  </q-page>
</template>

<script setup lang="ts">
//imports login and registration form components
import RegisterForm from '@/components/RegisterForm.vue';
import LoginForm from '@/components/LoginForm.vue';
</script>