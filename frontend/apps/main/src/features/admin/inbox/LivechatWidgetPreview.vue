<template>
  <div
    class="relative w-full h-[calc(100vh-13rem)] min-h-[620px] max-h-[880px] rounded-xl border border-border bg-muted overflow-hidden"
  >
    <!-- Widget window, themed independently of the admin app. -->
    <transition name="ld-preview-window">
      <div
        v-if="open"
        class="absolute top-4 inset-x-0 mx-auto max-w-[400px]"
        :style="{ bottom: windowBottom + 'px' }"
      >
        <div
          class="libredesk-widget-preview flex flex-col h-full bg-background text-foreground rounded-[24px] overflow-hidden"
          :style="[primaryStyle, { boxShadow: IFRAME_BOX_SHADOW, fontFamily: previewFont }]"
          :class="isDark ? 'dark' : 'light'"
        >
          <!-- Chat view -->
          <template v-if="view === 'chat'">
            <!-- Chat header -->
            <div class="flex h-16 items-center gap-1.5 border-b border-border px-[13px] shrink-0">
              <button
                type="button"
                :aria-label="$t('globals.messages.back')"
                :class="BACK_BUTTON_CLASS"
                @click="view = 'messages'"
              >
                <IconArrowBack class="size-5" />
              </button>
              <div class="flex min-w-0 items-center gap-2">
                <div
                  class="size-8 bg-secondary text-secondary-foreground flex items-center justify-center overflow-hidden shrink-0"
                  :class="openedExisting && samplePersona ? 'rounded-full' : 'rounded-[16.7%]'"
                >
                  <img
                    :src="openedExisting ? sampleAgent.avatar : launcherLogo"
                    alt=""
                    class="w-full h-full object-cover"
                  />
                </div>
                <div class="flex min-w-0 flex-col">
                  <h3 class="truncate text-sm font-semibold leading-[18px]">
                    {{ openedExisting ? sampleAgent.name : brandName }}
                  </h3>
                  <p class="text-[13px] leading-[18px] text-muted-foreground flex items-center gap-1">
                    <template v-if="replyExpectation">{{ replyExpectation }}</template>
                    <template v-else>
                      <span class="inline-block w-2 h-2 rounded-full bg-success"></span>
                      {{ $t('globals.terms.online', 1) }}
                    </template>
                  </p>
                </div>
              </div>
              <div class="ml-auto flex items-center text-muted-foreground">
                <span :class="BACK_BUTTON_CLASS"><IconMoreHoriz class="size-5" /></span>
                <span :class="BACK_BUTTON_CLASS"><IconClose class="size-5" /></span>
              </div>
            </div>

            <!-- Pre-chat form -->
            <template v-if="showPrechat && !openedExisting">
              <div class="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
                <div v-if="prechatConfig.title" class="text-xl text-foreground mb-2 text-center">
                  {{ prechatConfig.title }}
                </div>
                <div v-for="field in prechatFields" :key="field.key" class="space-y-2">
                  <div v-if="field.type === 'checkbox'" class="flex items-start gap-3">
                    <div class="size-4 mt-0.5 rounded-md border border-input shrink-0"></div>
                    <label class="text-sm font-medium">
                      {{ field.label
                      }}<span v-if="field.required" class="text-destructive"> *</span>
                    </label>
                  </div>
                  <template v-else-if="field.type === 'phone'">
                    <label class="text-sm font-medium">
                      {{ field.label
                      }}<span v-if="field.required" class="text-destructive"> *</span>
                    </label>
                    <div class="flex items-stretch">
                      <div
                        class="flex items-center gap-2 px-3 rounded-l-md border border-r-0 border-input text-sm text-muted-foreground"
                      >
                        <span>{{ $t('globals.terms.select') }}</span>
                        <IconExpandMore class="size-3.5 opacity-50" />
                      </div>
                      <Input
                        type="tel"
                        :placeholder="field.placeholder || ''"
                        readonly
                        class="rounded-l-none"
                      />
                    </div>
                  </template>
                  <template v-else>
                    <label class="text-sm font-medium">
                      {{ field.label
                      }}<span v-if="field.required" class="text-destructive"> *</span>
                    </label>
                    <Input
                      :type="field.type === 'number' ? 'number' : 'text'"
                      :placeholder="field.placeholder || ''"
                      readonly
                    />
                  </template>
                </div>
                <div class="space-y-2">
                  <label class="text-sm font-medium">
                    {{ $t('globals.terms.message', 1) }}<span class="text-destructive"> *</span>
                  </label>
                  <Textarea
                    :placeholder="$t('globals.terms.typeMessage')"
                    rows="3"
                    readonly
                    class="resize-none"
                  />
                </div>
              </div>
              <div class="p-4 border-t border-border shrink-0">
                <Button type="button" class="w-full">{{
                  $t('widget.prechatForm.startChat')
                }}</Button>
              </div>
            </template>

            <!-- Message thread -->
            <template v-else>
              <div class="flex-1 min-h-0 overflow-y-auto p-4 flex flex-col gap-4">
                <div v-if="config.chat_introduction" class="text-center">
                  <p class="text-muted-foreground text-sm">{{ config.chat_introduction }}</p>
                </div>
                <div
                  v-if="config.notice_banner?.enabled && config.notice_banner?.text"
                  class="flex items-start gap-2.5 rounded-xl border border-border bg-muted px-4 py-3"
                >
                  <IconCampaign class="mt-px size-[18px] shrink-0 text-primary" />
                  <p class="text-sm leading-[1.4] whitespace-pre-line">{{ config.notice_banner.text }}</p>
                </div>
                <div
                  v-if="!openedExisting && quickReplies.length"
                  class="flex flex-wrap justify-end gap-2 mt-auto"
                >
                  <Button
                    v-for="reply in quickReplies"
                    :key="reply"
                    type="button"
                    variant="outline"
                    size="sm"
                    class="h-auto max-w-full rounded-2xl py-1.5 text-left whitespace-normal shadow-md"
                    >{{ reply }}</Button
                  >
                </div>
                <template v-if="openedExisting">
                  <div
                    v-for="m in sampleMessages"
                    :key="m.id"
                    class="flex flex-col"
                    :class="m.type === 'user' ? 'items-end' : 'items-start'"
                  >
                    <div
                      class="max-w-[85%] px-4 py-3 rounded-[20px] text-sm leading-[1.4] break-words"
                      :class="
                        m.type === 'user'
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-muted text-foreground'
                      "
                    >
                      {{ m.content }}
                    </div>
                    <div v-if="m.type === 'agent'" class="text-xs text-muted-foreground mt-1.5">
                      {{ sampleAgent.name }}
                    </div>
                  </div>
                </template>
              </div>

              <!-- Message input -->
              <div class="px-4 pt-1 pb-3 shrink-0">
                <div class="rounded-2xl border border-input bg-background">
                  <div class="px-4 pt-3 pb-1">
                    <textarea
                      :placeholder="$t('globals.terms.typeMessage')"
                      rows="1"
                      readonly
                      class="block w-full resize-none border-0 bg-transparent p-0 text-sm leading-[21px] text-foreground placeholder:text-muted-foreground focus:outline-none"
                    ></textarea>
                  </div>
                  <div class="flex items-center gap-1 px-2 pb-2">
                    <span v-if="config.features?.file_upload" :class="COMPOSER_ACTION_CLASS">
                      <IconAttachFile class="size-5" />
                    </span>
                    <span v-if="config.features?.emoji" :class="COMPOSER_ACTION_CLASS">
                      <IconMood class="size-5" />
                    </span>
                    <span
                      class="ml-auto flex size-8 items-center justify-center rounded-full bg-foreground/10 text-background"
                    >
                      <IconArrowUpward class="size-5" />
                    </span>
                  </div>
                </div>
                <p
                  v-if="privacyNotice"
                  class="mt-2 text-center text-xs leading-[14px] text-muted-foreground"
                >
                  {{ privacyNotice.text }}
                  <span v-if="privacyNotice.url" class="underline underline-offset-2">{{
                    privacyNotice.link_text || privacyNotice.url
                  }}</span>
                </p>
              </div>
            </template>

            <div
              v-if="config.show_powered_by !== false"
              class="flex items-center justify-center pb-1.5 shrink-0"
            >
              <PoweredBy />
            </div>
          </template>

          <template v-else>
            <div class="flex-1 min-h-0 relative">
              <div v-if="view === 'home'" class="relative h-full bg-background">
                <div
                  class="pointer-events-none absolute inset-x-0 top-0"
                  :style="[headerStyle, { height: `${headerHeight + 56}px` }]"
                >
                  <div
                    v-if="showFade"
                    class="absolute inset-x-0 bottom-0 h-20"
                    :style="fadeStyle"
                  ></div>
                </div>
                <div class="relative h-full overflow-y-auto">
                  <div>
                    <div ref="headerRef" class="px-10 pb-6 pt-8">
                      <div class="flex h-10 items-center gap-3 pr-10">
                        <img
                          v-if="config.logo_url"
                          :src="config.logo_url"
                          :alt="config.brand_name"
                          class="max-h-10 max-w-[160px] object-contain"
                        />
                        <div
                          v-if="config.messenger?.show_team_avatars"
                          class="ml-auto flex items-center -space-x-0.5"
                        >
                          <span
                            v-for="n in 3"
                            :key="n"
                            class="flex size-10 items-center justify-center overflow-hidden rounded-full bg-secondary text-muted-foreground"
                          >
                            <img
                              v-if="usesPersonas && SAMPLE_PERSONAS[n - 1]"
                              :src="SAMPLE_PERSONAS[n - 1].avatar"
                              alt=""
                              class="size-full object-cover"
                            />
                            <IconPerson v-else class="size-[18px]" aria-hidden="true" />
                          </span>
                        </div>
                      </div>
                      <div class="mt-[70px]">
                        <h2
                          class="text-[28px] font-semibold leading-[34px] tracking-[-0.01em] break-words"
                          :class="subTextColorClass"
                        >
                          {{ parsedGreeting }}
                        </h2>
                        <p
                          class="text-[28px] font-semibold leading-[34px] tracking-[-0.01em] break-words"
                          :class="textColorClass"
                        >
                          {{ parsedIntroduction }}
                        </p>
                      </div>
                    </div>
                    <div v-if="canStartConversation" class="relative z-10 px-5 pb-2.5">
                      <button
                        type="button"
                        :class="CARD_CLASS"
                        class="flex w-full items-center justify-between gap-3 px-5 py-4 text-left"
                        @click="startNew"
                      >
                        <span class="text-sm font-semibold leading-5">{{ startButtonText }}</span>
                        <IconSend class="size-5 shrink-0 text-primary" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div v-if="homeItems.length" class="flex flex-col gap-2.5 px-5 pb-5">
                    <template v-for="(item, index) in homeItems" :key="index">
                      <section v-if="item.type === 'help'" :class="CARD_CLASS" class="p-2">
                        <button
                          type="button"
                          class="flex h-10 w-full items-center justify-between rounded-full bg-muted px-3 text-sm font-semibold"
                          @click="view = 'help'"
                        >
                          {{ $t('widget.searchArticles') }}
                          <IconSearch class="size-5 text-primary" aria-hidden="true" />
                        </button>
                        <button
                          v-for="article in featuredArticles"
                          :key="article.id"
                          type="button"
                          class="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm leading-[21px] text-muted-foreground hover:bg-muted"
                          @click="view = 'help'"
                        >
                          <span class="min-w-0 flex-1">{{ article.title }}</span>
                          <IconChevronRight class="size-5 shrink-0 text-primary" aria-hidden="true" />
                        </button>
                      </section>
                      <div
                        v-else-if="item.type === 'announcement'"
                        :class="CARD_CLASS"
                        class="overflow-hidden"
                      >
                        <img
                          v-if="item.image_url"
                          :src="item.image_url"
                          :alt="item.title"
                          class="w-full h-auto border-b border-border"
                        />
                        <div class="px-5 py-4 text-sm leading-[21px]">
                          <div class="font-semibold">
                            {{ item.title || $t('globals.terms.announcement') }}
                          </div>
                          <div v-if="item.description" class="mt-0.5 text-muted-foreground">
                            {{ item.description }}
                          </div>
                        </div>
                      </div>
                      <div v-else :class="CARD_CLASS" class="flex items-center gap-3 px-5 py-4">
                        <span class="min-w-0 flex-1 text-sm font-semibold leading-5">{{
                          item.text || item.url
                        }}</span>
                        <IconOpenInNew class="size-[18px] shrink-0 text-primary" aria-hidden="true" />
                      </div>
                    </template>
                  </div>
                </div>
              </div>

              <!-- Help -->
              <div v-else-if="view === 'help'" class="h-full flex flex-col">
                <header class="relative flex h-[52px] items-center justify-center px-[13px] shrink-0">
                  <button
                    v-if="helpCollection"
                    type="button"
                    :aria-label="$t('globals.messages.back')"
                    :class="BACK_BUTTON_CLASS"
                    class="absolute left-[13px]"
                    @click="helpPath.pop()"
                  >
                    <IconArrowBack class="size-5" />
                  </button>
                  <h3 class="text-lg font-semibold leading-none">{{ $t('globals.terms.help') }}</h3>
                  <span :class="BACK_BUTTON_CLASS" class="absolute right-[13px] text-muted-foreground">
                    <IconClose class="size-5" />
                  </span>
                </header>
                <div class="relative border-b border-border px-[13px] pb-2.5 shrink-0">
                  <IconSearch
                    class="absolute left-6 top-[21px] size-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    class="h-[42px] rounded-xl border-0 bg-muted pl-10 shadow-none"
                    :placeholder="$t('widget.searchArticles')"
                    readonly
                  />
                </div>
                <div class="flex-1 min-h-0 overflow-y-auto">
                  <p
                    v-if="!helpCollections.length && !helpArticles.length"
                    class="p-4 text-sm text-muted-foreground"
                  >
                    {{ $t('widget.noArticles') }}
                  </p>
                  <HelpCollectionList
                    v-else
                    :collection="helpCollection"
                    :collections="helpCollections"
                    :articles="helpArticles"
                    @collection="helpPath.push($event)"
                  />
                </div>
              </div>
              <!-- Messages -->
              <div v-else class="h-full flex flex-col relative">
                <div
                  class="relative flex h-[53px] items-center justify-center border-b border-border px-[13px] shrink-0"
                >
                  <h3 class="text-lg font-semibold leading-none text-foreground">
                    {{ $t('globals.terms.message', 2) }}
                  </h3>
                  <span :class="BACK_BUTTON_CLASS" class="absolute right-[13px] text-muted-foreground">
                    <IconClose class="size-5" />
                  </span>
                </div>
                <div class="flex-1 overflow-y-auto px-2.5 pb-24">
                  <button
                    type="button"
                    class="flex w-full items-center gap-3 rounded-lg px-3 text-left transition-colors hover:bg-accent"
                    @click="openExisting"
                  >
                    <div
                      class="size-10 rounded-full bg-secondary text-secondary-foreground flex items-center justify-center overflow-hidden shrink-0"
                    >
                      <img :src="sampleAgent.avatar" alt="" class="w-full h-full object-cover" />
                    </div>
                    <div class="min-w-0 flex-1 border-b border-border py-4">
                      <div class="flex items-center justify-between gap-2 text-sm leading-[21px]">
                        <span class="truncate text-foreground">
                          {{ sampleAgent.name }}
                        </span>
                        <span class="shrink-0 text-muted-foreground">2min</span>
                      </div>
                      <p class="truncate text-sm leading-[21px] text-muted-foreground">
                        {{ sampleLastMessage }}
                      </p>
                    </div>
                  </button>
                </div>
                <div
                  v-if="canStartFromMessages"
                  class="pointer-events-none absolute bottom-0 inset-x-0 h-[90px] bg-gradient-to-t from-background to-transparent"
                >
                  <div class="pointer-events-auto absolute bottom-5 inset-x-0 mx-auto w-fit">
                    <Button
                      type="button"
                      class="h-10 gap-2 rounded-[10px] px-4 font-semibold shadow-[0_0_25px_0_rgb(9_14_21/0.12)]"
                      @click="startNew"
                    >
                      {{ messagesButtonText }}
                      <IconSend class="size-[18px]" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              </div>
            </div>

            <div
              v-if="previewTabs.length > 1"
              class="flex border-t border-border bg-background shrink-0"
              :style="{ boxShadow: BAR_SHADOW }"
            >
              <button
                v-for="tab in previewTabs"
                :key="tab.value"
                type="button"
                :class="[
                  PREVIEW_NAV_TAB_CLASS,
                  view === tab.value ? 'text-foreground font-semibold' : 'text-muted-foreground'
                ]"
                @click="view = tab.value"
              >
                <component :is="view === tab.value ? tab.activeIcon : tab.icon" class="size-6" aria-hidden="true" />
                <span class="text-sm leading-5">{{ tab.label }}</span>
              </button>
            </div>
          </template>
        </div>
      </div>
    </transition>

    <!-- Proactive message, mirrors the card widget.js renders above the launcher. -->
    <div
      v-if="campaign && !open"
      class="absolute flex flex-col gap-2"
      :class="[isDark ? 'dark' : 'light', onLeft ? 'items-start' : 'items-end']"
      :style="campaignStyle"
    >
      <div
        v-if="campaignImage"
        class="relative w-full flex flex-col gap-2 p-3 border border-border rounded-[18px] bg-background text-foreground shadow-lg"
      >
        <img
          v-if="campaign.avatar"
          :src="campaign.avatar"
          alt=""
          class="absolute -top-2 -start-2 size-8 rounded-lg object-cover shadow"
        />
        <img :src="campaignImage" :alt="campaign.message" class="w-full max-h-72 object-cover rounded-xl" />
        <span class="text-xs text-muted-foreground">
          {{ campaign.sender }} • {{ $t('globals.relativeTime.now') }}
        </span>
      </div>
      <div
        v-else
        class="flex items-start border border-border rounded-xl bg-background text-foreground overflow-hidden shadow-lg"
      >
        <div class="flex items-start gap-2.5 flex-1 min-w-0 p-3 text-left">
          <img
            v-if="campaign.avatar"
            :src="campaign.avatar"
            alt=""
            class="size-7 rounded-full object-cover shrink-0"
          />
          <span class="min-w-0">
            <span class="block font-semibold text-sm">{{ campaign.sender }}</span>
            <span class="block text-sm line-clamp-3">{{ campaignText }}</span>
          </span>
        </div>
        <div class="flex items-center justify-center size-11 text-muted-foreground shrink-0">
          <IconClose class="size-4" />
        </div>
      </div>
      <span
        v-for="reply in campaign.quick_replies || []"
        :key="reply"
        class="max-w-full px-3.5 py-1.5 rounded-full border border-border bg-background text-sm shadow-md"
        :style="{ color: launcherColor }"
      >
        {{ reply }}
      </span>
    </div>

    <!-- Launcher -->
    <button
      type="button"
      :aria-label="open ? $t('globals.messages.closeChat') : $t('globals.messages.openChat')"
      class="absolute flex items-center justify-center rounded-full transition-transform motion-safe:can-hover:hover:scale-105"
      :style="launcherStyle"
      @click="open = !open"
    >
      <svg
        v-if="open"
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        :style="{ color: launcherIconColor }"
        aria-hidden="true"
      >
        <path
          fill-rule="evenodd"
          clip-rule="evenodd"
          d="M18.601 8.39897C18.269 8.06702 17.7309 8.06702 17.3989 8.39897L12 13.7979L6.60099 8.39897C6.26904 8.06702 5.73086 8.06702 5.39891 8.39897C5.06696 8.73091 5.06696 9.2691 5.39891 9.60105L11.3989 15.601C11.7309 15.933 12.269 15.933 12.601 15.601L18.601 9.60105C18.9329 9.2691 18.9329 8.73091 18.601 8.39897Z"
          fill="currentColor"
        />
      </svg>
      <svg
        v-else-if="usesDefaultLauncherLogo"
        width="26"
        height="26"
        viewBox="0 0 24 24"
        :style="{ color: launcherIconColor }"
        aria-hidden="true"
      >
        <path
          fill="currentColor"
          d="M8 3h9a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H9.4l-4.3 3.2A.7.7 0 0 1 4 21.6V7a4 4 0 0 1 4-4z"
        />
      </svg>
      <img
        v-else
        :src="launcherLogo"
        alt=""
        :class="launcherIconFull ? 'rounded-full object-cover' : 'object-contain'"
        :style="launcherIconStyle"
      />
    </button>
  </div>
</template>

<script setup>
const IFRAME_BOX_SHADOW = 'rgba(9, 14, 21, 0.16) 0px 5px 40px 0px'
const LAUNCHER_BOX_SHADOW =
  'rgba(9, 14, 21, 0.06) 0px 1px 6px 0px, rgba(9, 14, 21, 0.16) 0px 2px 32px 0px'
const BAR_SHADOW = '0 0 25px 0 rgb(9 14 21 / 0.06)'
const BACK_BUTTON_CLASS =
  'flex items-center justify-center size-9 rounded-[10px] hover:bg-foreground/5 text-muted-foreground'
const COMPOSER_ACTION_CLASS = 'flex size-8 items-center justify-center rounded-full text-muted-foreground'
const CARD_CLASS =
  'block rounded-xl border border-border bg-card shadow-[0_4px_28px_0_rgb(9_14_21/0.06),0_1px_4px_0_rgb(9_14_21/0.06)]'
const PREVIEW_NAV_TAB_CLASS = 'flex w-full flex-col items-center justify-center gap-1 pt-3.5 pb-3'

import { computed, ref, watch } from 'vue'
import PoweredBy from '@shared-ui/components/PoweredBy.vue'
import { useElementSize } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { Button } from '@shared-ui/components/ui/button'
import { Input } from '@shared-ui/components/ui/input'
import { Textarea } from '@shared-ui/components/ui/textarea'
import IconArrowBack from '~icons/material-symbols/chevron-left-rounded'
import IconArrowUpward from '~icons/material-symbols/arrow-upward-outline-rounded'
import IconAttachFile from '~icons/material-symbols/attach-file-outline-rounded'
import IconChevronRight from '~icons/material-symbols/chevron-right-outline-rounded'
import IconClose from '~icons/material-symbols/close-outline-rounded'
import IconExpandMore from '~icons/material-symbols/expand-more-rounded'
import IconCampaign from '~icons/material-symbols/campaign-outline-rounded'
import IconChat from '~icons/material-symbols/chat-outline-rounded'
import IconChatFilled from '~icons/material-symbols/chat-rounded'
import IconHelp from '~icons/material-symbols/help-outline-rounded'
import IconHelpFilled from '~icons/material-symbols/help-rounded'
import IconHome from '~icons/material-symbols/home-outline-rounded'
import IconHomeFilled from '~icons/material-symbols/home-rounded'
import IconMoreHoriz from '~icons/material-symbols/more-horiz-rounded'
import IconPerson from '~icons/material-symbols/person-rounded'
import IconSend from '~icons/material-symbols/send-rounded'
import IconMood from '~icons/material-symbols/mood-outline-rounded'
import IconOpenInNew from '~icons/material-symbols/open-in-new-outline-rounded'
import IconSearch from '~icons/material-symbols/search-outline-rounded'
import HelpCollectionList from '@shared-ui/components/HelpCollectionList.vue'
import { hexToHSL, getContrastingHSL } from '@shared-ui/utils/color'
import { renderTemplate } from '@shared-ui/utils/string'

const DEFAULT_LAUNCHER_LOGO = '/static/public/launcher-logo.png'
// The fictitious users that have a picture, as in internal/conversation/models/persona.go.
const SAMPLE_PERSONAS = [
  { name: 'Priscila', avatar: '/static/public/avatars/priscila.jpg' },
  { name: 'Leandro', avatar: '/static/public/avatars/leandro.jpg' }
]
const HEX_COLOR = /^#([0-9a-f]{6}|[0-9a-f]{3})$/i
const LAUNCHER_SIZE = 48
// Same stacks as the widget's font setting.
const FONT_STACKS = {
  system: "system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  inter: "'Inter', system-ui, sans-serif",
  geist: "'Geist', system-ui, sans-serif"
}
const DEFAULT_LAUNCHER_ICON_SCALE = 100
const SNIPPET_LENGTH = 240

const props = defineProps({
  userType: {
    type: String,
    default: 'visitors'
  },
  config: {
    type: Object,
    default: () => ({})
  }
})

const { t } = useI18n()

const previewFont = computed(() => FONT_STACKS[props.config.messenger?.font] || FONT_STACKS.system)
const homeSpace = computed(() => props.config.messenger?.home_space !== false)
const privacyNotice = computed(() => {
  const notice = props.config.messenger?.privacy_notice
  if (!notice?.enabled || !(notice.text?.trim() || notice.url)) return null
  return notice
})
const previewTabs = computed(() => {
  const tabs = []
  if (homeSpace.value) {
    tabs.push({ value: 'home', label: t('globals.terms.home'), icon: IconHome, activeIcon: IconHomeFilled })
  }
  tabs.push({ value: 'messages', label: t('globals.terms.message', 2), icon: IconChat, activeIcon: IconChatFilled })
  if (showHelpTab.value) {
    tabs.push({ value: 'help', label: t('globals.terms.help'), icon: IconHelp, activeIcon: IconHelpFilled })
  }
  return tabs
})

const open = ref(true)
const headerRef = ref(null)
const { height: headerHeight } = useElementSize(headerRef)

const view = ref(props.config.messenger?.home_space === false ? 'messages' : 'home')
watch(
  () => props.config.messenger?.home_space,
  (enabled) => {
    if (enabled === false && view.value === 'home') view.value = 'messages'
  }
)
// The preview can't send/receive, so a sample conversation stands in for a real one.
const openedExisting = ref(false)

const startNew = () => {
  openedExisting.value = false
  view.value = 'chat'
}
const openExisting = () => {
  openedExisting.value = true
  view.value = 'chat'
}

const isDark = computed(() => Boolean(props.config.dark))

const primaryStyle = computed(() => {
  const primary = props.config.colors?.primary
  if (!HEX_COLOR.test(primary)) return {}
  return {
    '--primary': hexToHSL(primary),
    '--primary-text': hexToHSL(primary),
    '--primary-foreground': getContrastingHSL(primary),
    '--brand': hexToHSL(primary),
    '--unread': hexToHSL(primary),
    '--unread-foreground': getContrastingHSL(primary)
  }
})

const parsedGreeting = computed(() =>
  renderTemplate(props.config.greeting_message || '', { firstName: '', lastName: '' })
)
const parsedIntroduction = computed(() =>
  renderTemplate(props.config.introduction_message || '', { firstName: '', lastName: '' })
)

const launcherLogo = computed(() => props.config.launcher?.logo_url || DEFAULT_LAUNCHER_LOGO)
const brandName = computed(() => props.config.brand_name || t('globals.terms.name'))

// With fictitious users on, one of them answers the sample conversation, as in the real chat.
const usesPersonas = computed(() => Boolean(props.config.fictitious_agents?.enabled))
const samplePersona = computed(() => (usesPersonas.value ? SAMPLE_PERSONAS[0] : null))
const sampleAgent = computed(
  () => samplePersona.value || { name: brandName.value, avatar: launcherLogo.value }
)

const replyExpectation = computed(() =>
  props.config.show_office_hours_in_chat ? props.config.chat_reply_expectation_message : ''
)

const headerStyle = computed(() => {
  const bg = props.config.home_screen?.background
  if (!bg?.type) {
    return { background: 'linear-gradient(to bottom, hsl(var(--primary)), hsl(var(--primary) / 0.82))' }
  }
  switch (bg.type) {
    case 'solid':
      return bg.color ? { backgroundColor: bg.color } : {}
    case 'gradient':
      return bg.gradient_start && bg.gradient_end
        ? { background: `linear-gradient(to bottom, ${bg.gradient_start}, ${bg.gradient_end})` }
        : {}
    case 'image':
      return bg.image_url
        ? {
            backgroundImage: `url(${bg.image_url})`,
            backgroundSize: 'cover',
            backgroundPosition: 'center'
          }
        : {}
    default:
      return {}
  }
})

const headerTextColor = computed(() => props.config.home_screen?.header_text_color)
const usesPrimaryHeader = computed(() => !props.config.home_screen?.background?.type)
const textColorClass = computed(() => {
  if (headerTextColor.value === 'black') return 'text-black'
  if (headerTextColor.value === 'white') return 'text-white'
  return usesPrimaryHeader.value ? 'text-primary-foreground' : 'text-foreground'
})
const subTextColorClass = computed(() => {
  if (headerTextColor.value === 'black') return 'text-black/60'
  if (headerTextColor.value === 'white') return 'text-white/60'
  return usesPrimaryHeader.value ? 'text-primary-foreground/60' : 'text-muted-foreground'
})

const showFade = computed(
  () => usesPrimaryHeader.value || Boolean(props.config.home_screen?.fade_background)
)
const fadeStyle = {
  background:
    'linear-gradient(to bottom, transparent 0%, hsl(var(--background) / 0.08) 20%, hsl(var(--background) / 0.32) 45%, hsl(var(--background) / 0.72) 72%, hsl(var(--background)) 100%)'
}

const userTypeConfig = computed(() => props.config[props.userType] || {})

const canStartConversation = computed(() => Boolean(userTypeConfig.value.allow_start_conversation))

// The messages tab always previews an existing conversation, so it follows the multiple rule too.
const canStartFromMessages = computed(
  () => canStartConversation.value && userTypeConfig.value.prevent_multiple_conversations !== true
)

const startButtonText = computed(
  () => userTypeConfig.value.start_conversation_button_text || t('globals.messages.sendUsMessage')
)
const messagesButtonText = computed(
  () =>
    userTypeConfig.value.start_conversation_button_text ||
    t('globals.messages.startNewConversation')
)

const sampleMessages = computed(() => [
  {
    id: 1,
    type: 'agent',
    content: parsedIntroduction.value || t('globals.messages.sendUsMessage')
  },
  { id: 2, type: 'user', content: t('admin.inbox.livechat.preview.sampleUserMessage') },
  { id: 3, type: 'agent', content: t('admin.inbox.livechat.preview.sampleAgentReply') }
])
const sampleLastMessage = computed(
  () => sampleMessages.value[sampleMessages.value.length - 1].content
)

const helpConfig = computed(() => props.config.help || {})
const helpAudience = computed(() => helpConfig.value[props.userType] || {})
const helpEnabled = computed(() => Boolean(helpConfig.value.help_center_id))
const showHelpTab = computed(() => helpEnabled.value && Boolean(helpAudience.value.tab))

const featuredArticles = computed(() =>
  (helpConfig.value.featured_ids || [])
    .map((id) => (props.config.help_articles || []).find((article) => article.id === id))
    .filter(Boolean)
)

const helpPath = ref([])
const helpCollection = computed(() => helpPath.value.at(-1))
const helpCollections = computed(
  () => helpCollection.value?.children || props.config.help_tree || []
)
const helpArticles = computed(() => helpCollection.value?.articles || [])
watch(
  () => helpConfig.value.help_center_id,
  () => {
    helpPath.value = []
  }
)

const homeItems = computed(() =>
  (props.config.home_apps || []).filter((item) => item.type !== 'help' || helpEnabled.value)
)

const campaign = computed(() => props.config.preview_campaign || null)
watch(
  () => campaign.value?.id ?? null,
  (campaignId) => {
    if (campaignId !== null) open.value = false
  }
)
const campaignImage = computed(() => {
  const src = campaign.value?.image
  return src && (/^https?:\/\//i.test(src) || /^\/(?!\/)/.test(src)) ? src : ''
})
const campaignText = computed(() => campaign.value?.message?.slice(0, SNIPPET_LENGTH) || '')
const quickReplies = computed(() => {
  const replies = userTypeConfig.value.quick_replies
  if (Array.isArray(replies)) return replies
  return typeof replies === 'string'
    ? replies
        .split('\n')
        .map((reply) => reply.trim())
        .filter(Boolean)
    : []
})

const prechatConfig = computed(() => {
  const shared = props.config.prechat_form || {}
  const audience = shared[props.userType]
  return audience && typeof audience === 'object' ? audience : shared
})
const prechatFields = computed(() =>
  (prechatConfig.value.fields || [])
    .filter((f) => f.enabled)
    .sort((a, b) => (a.order || 0) - (b.order || 0))
)
const showPrechat = computed(
  () =>
    Boolean(props.config.prechat_form?.enabled) &&
    (prechatConfig.value.enabled ?? true) &&
    prechatFields.value.length > 0
)

const onLeft = computed(() => props.config.launcher?.position === 'left')

// Spacing is clamped so large values still render inside the preview stage.
const clampSpacing = (value) => Math.min(Number(value) || 20, 40)
const clampedSide = computed(() => clampSpacing(props.config.launcher?.spacing?.side))
const clampedBottom = computed(() => clampSpacing(props.config.launcher?.spacing?.bottom))
const windowBottom = computed(() => clampedBottom.value + LAUNCHER_SIZE + 16)
const launcherIconScale = computed(
  () => Number(props.config.launcher?.icon_scale) || DEFAULT_LAUNCHER_ICON_SCALE
)
const launcherIconFull = computed(() => launcherIconScale.value >= 100)
// The bundled Libredesk logo is drawn in a single colour: white in light mode, black in dark mode.
const usesDefaultLauncherLogo = computed(() => {
  const url = props.config.launcher?.logo_url || ''
  return !url || url.endsWith(DEFAULT_LAUNCHER_LOGO)
})
const launcherIconStyle = computed(() => ({
  width: launcherIconScale.value + '%',
  height: launcherIconScale.value + '%',
  filter: usesDefaultLauncherLogo.value
    ? isDark.value
      ? 'brightness(0)'
      : 'brightness(0) invert(1)'
    : 'none'
}))

const launcherColor = computed(() => {
  const c = props.config.launcher?.color
  if (HEX_COLOR.test(c)) return c
  const primary = props.config.colors?.primary
  return HEX_COLOR.test(primary) ? primary : '#000000'
})
const launcherIconColor = computed(() => `hsl(${getContrastingHSL(launcherColor.value)})`)
const campaignStyle = computed(() => ({
  bottom: windowBottom.value + 'px',
  [onLeft.value ? 'left' : 'right']: clampedSide.value + 'px',
  width: `min(${campaignImage.value ? 300 : 280}px, calc(100% - ${clampedSide.value * 2}px))`
}))
const launcherStyle = computed(() => ({
  boxShadow: LAUNCHER_BOX_SHADOW,
  width: LAUNCHER_SIZE + 'px',
  height: LAUNCHER_SIZE + 'px',
  backgroundColor: launcherColor.value,
  bottom: clampedBottom.value + 'px',
  [onLeft.value ? 'left' : 'right']: clampedSide.value + 'px'
}))
</script>

<style scoped>
.ld-preview-window-enter-active,
.ld-preview-window-leave-active {
  transition:
    opacity 0.15s ease,
    transform 0.15s ease;
}
.ld-preview-window-enter-from,
.ld-preview-window-leave-to {
  opacity: 0;
  transform: translateY(8px);
}
@media (prefers-reduced-motion: reduce) {
  .ld-preview-window-enter-active,
  .ld-preview-window-leave-active {
    transition-property: opacity;
  }
  .ld-preview-window-enter-from,
  .ld-preview-window-leave-to {
    transform: none;
  }
}
</style>

<style>
/* Same neutral palette as the widget (apps/widget/src/assets/widget.css), so the preview matches it. */
.libredesk-widget-preview.light {
  --background: 0 0% 100%;
  --foreground: 220 13% 9%;
  --card: 0 0% 100%;
  --card-foreground: 220 13% 9%;
  --secondary: 0 0% 96%;
  --secondary-foreground: 220 13% 9%;
  --muted: 0 0% 96%;
  --muted-foreground: 216 4% 44%;
  --accent: 0 0% 96%;
  --accent-foreground: 220 13% 9%;
  --border: 0 0% 93%;
  --input: 0 0% 90%;
  --tonal: 0 0% 96%;
  --tonal-foreground: 220 13% 9%;
  --disabled: 0 0% 96%;
  --disabled-foreground: 216 4% 64%;
  --outline: hsl(0 0% 88%);
  --chat-composer: #FFFFFF;
  --chat-hover: rgb(9 14 21 / 0.05);
  --chat-hover-strong: rgb(9 14 21 / 0.08);
}
.libredesk-widget-preview.dark {
  --background: 220 9% 10%;
  --foreground: 0 0% 98%;
  --card: 220 8% 14%;
  --card-foreground: 0 0% 98%;
  --secondary: 220 7% 18%;
  --secondary-foreground: 0 0% 98%;
  --muted: 220 7% 18%;
  --muted-foreground: 220 5% 66%;
  --accent: 220 7% 20%;
  --accent-foreground: 0 0% 98%;
  --border: 220 6% 21%;
  --input: 220 6% 26%;
  --tonal: 220 7% 18%;
  --tonal-foreground: 0 0% 98%;
  --disabled: 220 7% 18%;
  --disabled-foreground: 220 5% 46%;
  --outline: hsl(220 6% 28%);
  --chat-composer: hsl(220 8% 14%);
  --chat-hover: rgb(255 255 255 / 0.06);
  --chat-hover-strong: rgb(255 255 255 / 0.1);
}
</style>
