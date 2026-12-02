<template>
  <!-- root welcome page centering logo and navigation button -->
  <q-page class="flex flex-center">
    <div class="column items-center">
      <!-- main application logo image -->
      <img
        alt="Flack logo"
        src="~@/assets/FlackLogo.png"
        style="width: 200px; height: 200px"
      />

      <!-- navigates user to authentication landing page -->
      <q-btn class="q-mt-md" color="primary" to="/landing" label="Go to landing page" no-caps />
    </div>
  </q-page>
</template>

<script setup lang="ts">
//no reactive state or setup logic needed on initial splash page
</script>