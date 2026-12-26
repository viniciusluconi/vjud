<script setup>
import { Toaster as Sonner } from 'vue-sonner'
</script>

<template>
  <Sonner
    v-bind="$attrs"
    :toast-options="{
      classes: {
        toast: 'app-toast',
        icon: 'shrink-0'
      }
    }"
  />
</template>

<style>
/* WhatsApp's notice: near-black in both themes, with the accent for its button. */
[data-sonner-toast].app-toast {
  gap: 12px;
  padding: 14px 16px;
  border: 0;
  border-radius: 13px;
  background: #0a0a0a;
  color: #fff;
  font-size: 14px;
  line-height: 21px;
  box-shadow: 0 2px 5px rgb(11 20 26 / 0.26);
}

[data-sonner-toast].app-toast [data-title] {
  font-weight: 400;
  line-height: inherit;
}

[data-sonner-toast].app-toast [data-description] {
  color: rgb(255 255 255 / 0.6);
}

[data-sonner-toast].app-toast [data-button] {
  height: 32px;
  padding: 0 12px;
  border-radius: 9999px;
  background: transparent;
  color: #21c063;
  font-size: 14px;
  font-weight: 600;
}

[data-sonner-toast].app-toast [data-close-button] {
  --toast-close-button-start: auto;
  --toast-close-button-end: 0;
  --toast-close-button-transform: translate(35%, -35%);
  border-color: rgb(255 255 255 / 0.2);
  background: #0a0a0a;
  color: rgb(255 255 255 / 0.6);
}

[data-sonner-toast].app-toast [data-close-button]:hover {
  background: #242626;
  color: #fff;
}

[data-sonner-toast].app-toast[data-type='success'] [data-icon] {
  color: #21c063;
}
[data-sonner-toast].app-toast[data-type='error'] [data-icon] {
  color: #fb5061;
}
[data-sonner-toast].app-toast[data-type='warning'] [data-icon] {
  color: #ffd279;
}
[data-sonner-toast].app-toast[data-type='info'] [data-icon] {
  color: #53bdeb;
}
</style>
