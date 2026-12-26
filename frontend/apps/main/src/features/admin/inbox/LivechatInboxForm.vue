<template>
  <form ref="formEl" @submit="onSubmit" novalidate class="space-y-6 w-full">
    <Tabs v-model="activeTab" class="w-full">
      <AdminToolbar>
        <template #left>
          <TabsList>
            <TabsTrigger value="general">{{ $t('globals.terms.general') }}</TabsTrigger>
            <TabsTrigger value="appearance">{{ $t('globals.terms.appearance') }}</TabsTrigger>
            <TabsTrigger value="content">{{ $t('globals.terms.content', 1) }}</TabsTrigger>
            <TabsTrigger value="conversations">{{
              $t('globals.terms.conversation', 2)
            }}</TabsTrigger>
            <TabsTrigger value="setup">{{ $t('globals.terms.setup') }}</TabsTrigger>
          </TabsList>
        </template>
      </AdminToolbar>

      <div class="mt-8">
        <div v-show="activeTab === 'general'">
          <Accordion type="single" collapsible :model-value="activeSection" class="w-full" @update:model-value="toggleSection">
            <AccordionItem value="basics" data-section="basics">
              <AccordionTrigger class="text-base">{{
                $t('globals.terms.general')
              }}</AccordionTrigger>
              <AccordionContent force-mount class="space-y-8 pt-2">
                <FormField v-slot="{ componentField, handleChange }" name="enabled">
                  <FormItem>
                    <SwitchField
                      :checked="componentField.modelValue"
                      :title="$t('globals.terms.enabled')"
                      @update:checked="handleChange"
                    />
                  </FormItem>
                </FormField>

                <FormField v-slot="{ componentField, handleChange }" name="csat_enabled">
                  <FormItem>
                    <SwitchField
                      :title="$t('admin.inbox.csatSurveys')"
                      :description="$t('admin.inbox.csatSurveys.description_1')"
                      :checked="componentField.modelValue"
                      @update:checked="handleChange"
                    />
                  </FormItem>
                  <p :class="HINT_CLASS">
                    <IconLightbulb class="size-4" />
                    <span>{{ $t('admin.inbox.csatSurveys.description_3') }}</span>
                  </p>
                </FormField>

                <FormField v-slot="{ componentField, handleChange }" name="prompt_tags_on_reply">
                  <FormItem>
                    <SwitchField
                      :title="$t('admin.inbox.promptTagsOnReply')"
                      :description="$t('admin.inbox.promptTagsOnReply.description')"
                      :checked="componentField.modelValue"
                      @update:checked="handleChange"
                    />
                  </FormItem>
                </FormField>

                <div class="space-y-4">
                  <FormField
                    v-slot="{ componentField, handleChange }"
                    name="config.fictitious_agents.enabled"
                  >
                    <FormItem>
                      <SwitchField
                        :title="$t('admin.inbox.livechat.fictitiousAgents')"
                        :description="$t('admin.inbox.livechat.fictitiousAgents.description')"
                        :checked="componentField.modelValue"
                        @update:checked="handleChange"
                      />
                    </FormItem>
                  </FormField>

                  <FormGrid v-if="form.values.config?.fictitious_agents?.enabled" compact>
                    <FormField v-slot="{ componentField }" name="config.fictitious_agents.count" keep-value>
                      <FormItem>
                        <FormLabel>{{ $t('admin.inbox.livechat.fictitiousAgents.count') }}</FormLabel>
                        <FormControl>
                          <Input type="number" min="1" max="10" v-bind="componentField" />
                        </FormControl>
                        <FormDescription>{{
                          $t('admin.inbox.livechat.fictitiousAgents.count.description')
                        }}</FormDescription>
                        <FormMessage />
                      </FormItem>
                    </FormField>
                  </FormGrid>
                </div>

                <FormGrid>
                  <FormField v-slot="{ componentField }" name="name">
                    <FormItem>
                      <FormLabel>{{ $t('globals.terms.name') }}</FormLabel>
                      <FormControl>
                        <Input maxlength="140" type="text" placeholder="" v-bind="componentField" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  </FormField>

                  <FormField v-slot="{ componentField }" name="config.brand_name">
                    <FormItem>
                      <FormLabel>{{ $t('globals.terms.brandName') }}</FormLabel>
                      <FormControl>
                        <Input type="text" placeholder="" v-bind="componentField" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  </FormField>

                  <FormField v-slot="{ componentField }" name="config.website_url">
                    <FormItem>
                      <FormLabel>{{ $t('admin.inbox.livechat.websiteUrl') }}</FormLabel>
                      <FormControl>
                        <Input
                          type="url"
                          placeholder="https://example.com"
                          v-bind="componentField"
                        />
                      </FormControl>
                      <FormDescription>{{
                        $t('admin.inbox.livechat.websiteUrl.description')
                      }}</FormDescription>
                      <FormMessage />
                    </FormItem>
                  </FormField>
                </FormGrid>

                <FormGrid compact>
                  <FormField v-slot="{ componentField }" name="config.language">
                    <FormItem>
                      <FormLabel>{{ $t('globals.terms.language') }}</FormLabel>
                      <FormControl>
                        <Select v-bind="componentField">
                          <SelectTrigger>
                            <SelectValue :placeholder="$t('admin.general.language.placeholder')" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="auto">{{
                              $t('admin.inbox.livechat.language.auto')
                            }}</SelectItem>
                            <SelectItem
                              v-for="lang in availableLanguages"
                              :key="lang.code"
                              :value="lang.code"
                            >
                              {{ lang.name }}
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </FormControl>
                    </FormItem>
                  </FormField>

                  <FormField
                    v-if="form.values.config?.language === 'auto'"
                    v-slot="{ componentField }"
                    name="config.fallback_language"
                  >
                    <FormItem>
                      <FormLabel>{{ $t('admin.inbox.livechat.fallbackLanguage') }}</FormLabel>
                      <FormControl>
                        <Select v-bind="componentField">
                          <SelectTrigger>
                            <SelectValue :placeholder="$t('admin.general.language.placeholder')" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem
                              v-for="lang in availableLanguages"
                              :key="lang.code"
                              :value="lang.code"
                            >
                              {{ lang.name }}
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </FormControl>
                      <FormDescription>{{
                        $t('admin.inbox.livechat.fallbackLanguage.description')
                      }}</FormDescription>
                    </FormItem>
                  </FormField>
                </FormGrid>
              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="continuity" data-section="continuity">
              <AccordionTrigger class="text-base">{{
                $t('admin.inbox.livechat.conversationContinuity')
              }}</AccordionTrigger>
              <AccordionContent force-mount class="space-y-8 pt-2">
                <FormGrid compact>
                  <FormField v-slot="{ componentField }" name="linked_email_inbox_id">
                    <FormItem class="col-span-full">
                      <FormLabel>{{ $t('admin.inbox.livechat.conversationContinuity') }}</FormLabel>
                      <FormControl>
                        <Select v-bind="componentField">
                          <SelectTrigger>
                            <SelectValue :placeholder="$t('placeholders.selectInbox')" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem :value="0">{{ $t('globals.terms.none') }}</SelectItem>
                            <SelectItem
                              v-for="inbox in emailInboxes"
                              :key="inbox.id"
                              :value="inbox.id"
                            >
                              {{ inbox.name }}
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </FormControl>
                      <FormDescription>
                        {{ $t('admin.inbox.livechat.conversationContinuity.description') }}
                      </FormDescription>
                    </FormItem>
                  </FormField>

                  <template v-if="form.values.linked_email_inbox_id">
                    <FormField
                      v-slot="{ componentField }"
                      name="config.continuity.offline_threshold"
                    >
                      <FormItem>
                        <FormLabel>{{
                          $t('admin.inbox.livechat.continuity.offlineThreshold')
                        }}</FormLabel>
                        <FormControl>
                          <Input type="text" placeholder="10m" v-bind="componentField" />
                        </FormControl>
                        <FormDescription>{{
                          $t('admin.inbox.livechat.continuity.offlineThreshold.description')
                        }}</FormDescription>
                        <FormMessage />
                      </FormItem>
                    </FormField>

                    <FormField
                      v-slot="{ componentField }"
                      name="config.continuity.max_messages_per_email"
                    >
                      <FormItem>
                        <FormLabel>{{
                          $t('admin.inbox.livechat.continuity.maxMessagesPerEmail')
                        }}</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            :min="1"
                            :max="100"
                            placeholder="10"
                            v-bind="componentField"
                          />
                        </FormControl>
                        <FormDescription>{{
                          $t('admin.inbox.livechat.continuity.maxMessagesPerEmail.description')
                        }}</FormDescription>
                        <FormMessage />
                      </FormItem>
                    </FormField>

                    <FormField
                      v-slot="{ componentField }"
                      name="config.continuity.min_email_interval"
                    >
                      <FormItem>
                        <FormLabel>{{
                          $t('admin.inbox.livechat.continuity.minEmailInterval')
                        }}</FormLabel>
                        <FormControl>
                          <Input type="text" placeholder="15m" v-bind="componentField" />
                        </FormControl>
                        <FormDescription>{{
                          $t('admin.inbox.livechat.continuity.minEmailInterval.description')
                        }}</FormDescription>
                        <FormMessage />
                      </FormItem>
                    </FormField>
                  </template>
                </FormGrid>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>

        <div v-show="activeTab === 'appearance'">
          <Accordion type="single" collapsible :model-value="activeSection" class="w-full" @update:model-value="toggleSection">
            <AccordionItem value="appearance" data-section="appearance">
              <AccordionTrigger class="text-base">{{ $t('globals.terms.theme') }}</AccordionTrigger>
              <AccordionContent force-mount class="space-y-8 pt-2">
                <FormField v-slot="{ componentField }" name="config.theme">
                  <FormItem>
                    <FormLabel>{{ $t('globals.terms.theme') }}</FormLabel>
                    <FormControl>
                      <RadioGroup v-bind="componentField" class="flex gap-4">
                        <div class="flex items-center space-x-2">
                          <RadioGroupItem id="theme-system" value="system" />
                          <Label for="theme-system">{{ $t('globals.terms.matchSystem') }}</Label>
                        </div>
                        <div class="flex items-center space-x-2">
                          <RadioGroupItem id="theme-light" value="light" />
                          <Label for="theme-light">{{ $t('globals.terms.light') }}</Label>
                        </div>
                        <div class="flex items-center space-x-2">
                          <RadioGroupItem id="theme-dark" value="dark" />
                          <Label for="theme-dark">{{ $t('globals.terms.dark') }}</Label>
                        </div>
                      </RadioGroup>
                    </FormControl>
                    <FormDescription>{{ $t('globals.messages.matchSystemHint') }}</FormDescription>
                    <FormMessage />
                  </FormItem>
                </FormField>

                <FormField v-slot="{ componentField, handleChange }" name="config.show_powered_by">
                  <FormItem>
                    <SwitchField
                      :title="$t('admin.inbox.livechat.showPoweredBy')"
                      :description="$t('admin.inbox.livechat.showPoweredBy.description')"
                      :checked="componentField.modelValue"
                      @update:checked="handleChange"
                    />
                  </FormItem>
                </FormField>

                <FormField v-slot="{ componentField }" name="config.messenger.font">
                  <FormItem>
                    <FormLabel>{{ $t('admin.inbox.livechat.font') }}</FormLabel>
                    <FormControl>
                      <RadioGroup v-bind="componentField" class="flex flex-wrap gap-4">
                        <div
                          v-for="font in MESSENGER_FONTS"
                          :key="font.value"
                          class="flex items-center space-x-2"
                        >
                          <RadioGroupItem :id="`font-${font.value}`" :value="font.value" />
                          <Label :for="`font-${font.value}`" :style="{ fontFamily: font.stack }">{{
                            $t(font.label)
                          }}</Label>
                        </div>
                      </RadioGroup>
                    </FormControl>
                    <FormDescription>{{ $t('admin.inbox.livechat.font.description') }}</FormDescription>
                    <FormMessage />
                  </FormItem>
                </FormField>

                <FormField
                  v-slot="{ componentField, handleChange }"
                  name="config.messenger.show_team_avatars"
                >
                  <FormItem>
                    <SwitchField
                      :title="$t('admin.inbox.livechat.showTeamAvatars')"
                      :description="$t('admin.inbox.livechat.showTeamAvatars.description')"
                      :checked="componentField.modelValue"
                      @update:checked="handleChange"
                    />
                  </FormItem>
                </FormField>
              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="branding" data-section="branding">
              <AccordionTrigger class="text-base">{{
                $t('globals.terms.branding')
              }}</AccordionTrigger>
              <AccordionContent force-mount class="space-y-8 pt-2">
                <div class="space-y-4">
                  <Tabs :model-value="editingTheme" @update:model-value="editingTheme = $event">
                    <AdminToolbar>
                      <template #left>
                        <TabsList variant="track">
                          <TabsTrigger value="light" class="gap-2">
                            <IconLightMode class="size-4" />
                            {{ $t('globals.terms.light') }}
                          </TabsTrigger>
                          <TabsTrigger value="dark" class="gap-2">
                            <IconDarkMode class="size-4" />
                            {{ $t('globals.terms.dark') }}
                          </TabsTrigger>
                        </TabsList>
                      </template>
                    </AdminToolbar>
                  </Tabs>

                  <FormField
                    v-slot="{ componentField }"
                    :name="`${brandingPath}.logo_url`"
                    keep-value
                  >
                    <FormItem>
                      <FormLabel>{{ $t('globals.terms.logoUrl') }}</FormLabel>
                      <FormControl>
                        <ImageUrlInput placeholder="https://example.com/logo.png" v-bind="componentField" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  </FormField>

                  <div class="grid grid-cols-2 gap-4">
                    <FormField
                      v-slot="{ componentField }"
                      :name="`${brandingPath}.colors.primary`"
                      keep-value
                    >
                      <FormItem>
                        <FormLabel>{{ $t('globals.terms.primaryColor', 1) }}</FormLabel>
                        <FormControl>
                          <Input type="color" class="h-9 w-24 p-1" v-bind="componentField" />
                        </FormControl>
                        <FormMessage />
                        <p
                          v-if="lowPrimaryContrast"
                          class="text-sm text-destructive flex items-start gap-1.5"
                        >
                          <IconWarning class="size-4 shrink-0 mt-0.5" />
                          <span>{{
                            $t('admin.inbox.livechat.colors.primary.contrastWarning')
                          }}</span>
                        </p>
                      </FormItem>
                    </FormField>
                  </div>

                  <h5 class="ui-subheading pt-2">
                    {{ $t('globals.terms.homeScreen') }}
                  </h5>

                  <FormField
                    v-slot="{ componentField }"
                    :name="`${brandingPath}.home_screen.header_text_color`"
                    keep-value
                  >
                    <FormItem>
                      <FormLabel>{{ $t('globals.messages.headerTextColor') }}</FormLabel>
                      <FormControl>
                        <RadioGroup v-bind="componentField" class="flex gap-4">
                          <div class="flex items-center space-x-2">
                            <RadioGroupItem id="text-black" value="black" />
                            <Label for="text-black">{{ $t('globals.terms.black') }}</Label>
                          </div>
                          <div class="flex items-center space-x-2">
                            <RadioGroupItem id="text-white" value="white" />
                            <Label for="text-white">{{ $t('globals.terms.white') }}</Label>
                          </div>
                        </RadioGroup>
                      </FormControl>
                      <FormDescription>{{
                        $t('admin.inbox.livechat.homeScreen.headerTextColor.description')
                      }}</FormDescription>
                      <p
                        v-if="lowHeaderContrast"
                        class="text-sm text-destructive flex items-start gap-1.5"
                      >
                        <IconWarning class="size-4 shrink-0 mt-0.5" />
                        <span>{{
                          $t('admin.inbox.livechat.homeScreen.headerTextColor.contrastWarning')
                        }}</span>
                      </p>
                    </FormItem>
                  </FormField>

                  <FormField
                    v-slot="{ componentField }"
                    :name="`${brandingPath}.home_screen.background.type`"
                    keep-value
                  >
                    <FormItem>
                      <FormLabel>{{ $t('globals.terms.background') }}</FormLabel>
                      <FormControl>
                        <RadioGroup
                          v-bind="componentField"
                          @update:model-value="onBackgroundTypeChange"
                          class="flex gap-4"
                        >
                          <div class="flex items-center space-x-2">
                            <RadioGroupItem id="bg-solid" value="solid" />
                            <Label for="bg-solid">{{ $t('globals.terms.solid') }}</Label>
                          </div>
                          <div class="flex items-center space-x-2">
                            <RadioGroupItem id="bg-gradient" value="gradient" />
                            <Label for="bg-gradient">{{ $t('globals.terms.gradient') }}</Label>
                          </div>
                          <div class="flex items-center space-x-2">
                            <RadioGroupItem id="bg-image" value="image" />
                            <Label for="bg-image">{{ $t('globals.terms.image', 1) }}</Label>
                          </div>
                        </RadioGroup>
                      </FormControl>
                    </FormItem>
                  </FormField>

                  <div v-if="activeBackgroundType === 'solid'" class="grid grid-cols-2 gap-4">
                    <FormField
                      v-slot="{ componentField }"
                      :name="`${brandingPath}.home_screen.background.color`"
                      keep-value
                    >
                      <FormItem>
                        <FormLabel>{{ $t('globals.messages.backgroundColor') }}</FormLabel>
                        <FormControl>
                          <Input type="color" class="h-9 w-24 p-1" v-bind="componentField" />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    </FormField>
                  </div>

                  <div v-if="activeBackgroundType === 'gradient'" class="flex gap-8">
                    <FormField
                      v-slot="{ componentField }"
                      :name="`${brandingPath}.home_screen.background.gradient_start`"
                      keep-value
                    >
                      <FormItem>
                        <FormLabel>{{ $t('globals.messages.gradientStart') }}</FormLabel>
                        <FormControl>
                          <Input type="color" class="h-9 w-24 p-1" v-bind="componentField" />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    </FormField>
                    <FormField
                      v-slot="{ componentField }"
                      :name="`${brandingPath}.home_screen.background.gradient_end`"
                      keep-value
                    >
                      <FormItem>
                        <FormLabel>{{ $t('globals.messages.gradientEnd') }}</FormLabel>
                        <FormControl>
                          <Input type="color" class="h-9 w-24 p-1" v-bind="componentField" />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    </FormField>
                  </div>

                  <FormField
                    v-if="activeBackgroundType === 'image'"
                    v-slot="{ componentField }"
                    :name="`${brandingPath}.home_screen.background.image_url`"
                    keep-value
                  >
                    <FormItem>
                      <FormLabel>{{ $t('globals.messages.backgroundImageUrl') }}</FormLabel>
                      <FormControl>
                        <ImageUrlInput placeholder="https://example.com/background.jpg" v-bind="componentField" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  </FormField>

                  <FormField
                    v-slot="{ componentField, handleChange }"
                    :name="`${brandingPath}.home_screen.fade_background`"
                    keep-value
                  >
                    <FormItem>
                      <SwitchField
                        :title="$t('admin.inbox.livechat.homeScreen.fadeBackground')"
                        :description="
                          $t('admin.inbox.livechat.homeScreen.fadeBackground.description')
                        "
                        :checked="componentField.modelValue"
                        @update:checked="handleChange"
                      />
                    </FormItem>
                  </FormField>
                </div>
              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="launcher" data-section="launcher">
              <AccordionTrigger class="text-base">{{
                $t('admin.inbox.livechat.launcher')
              }}</AccordionTrigger>
              <AccordionContent force-mount class="space-y-8 pt-2">
                <div class="space-y-4">
                  <Tabs :model-value="editingTheme" @update:model-value="editingTheme = $event">
                    <AdminToolbar>
                      <template #left>
                        <TabsList variant="track">
                          <TabsTrigger value="light" class="gap-2">
                            <IconLightMode class="size-4" />
                            {{ $t('globals.terms.light') }}
                          </TabsTrigger>
                          <TabsTrigger value="dark" class="gap-2">
                            <IconDarkMode class="size-4" />
                            {{ $t('globals.terms.dark') }}
                          </TabsTrigger>
                        </TabsList>
                      </template>
                    </AdminToolbar>
                  </Tabs>

                  <div class="grid grid-cols-2 gap-4">
                    <FormField
                      v-slot="{ componentField }"
                      :name="`${brandingPath}.launcher.logo_url`"
                      keep-value
                    >
                      <FormItem>
                        <FormLabel>{{ $t('admin.inbox.livechat.launcher.logo') }}</FormLabel>
                        <FormControl>
                          <ImageUrlInput placeholder="https://example.com/launcher-logo.png" v-bind="componentField" />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    </FormField>

                    <FormField
                      v-slot="{ componentField }"
                      :name="`${brandingPath}.launcher.color`"
                      keep-value
                    >
                      <FormItem>
                        <FormLabel>{{ $t('admin.inbox.livechat.launcher.color') }}</FormLabel>
                        <FormControl>
                          <Input type="color" class="h-9 w-24 p-1" v-bind="componentField" />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    </FormField>
                  </div>

                  <FormField v-slot="{ componentField }" name="config.launcher.position">
                    <FormItem>
                      <FormLabel>{{ $t('admin.inbox.livechat.launcher.position') }}</FormLabel>
                      <FormControl>
                        <Select v-bind="componentField">
                          <SelectTrigger>
                            <SelectValue :placeholder="$t('placeholders.selectPosition')" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="left">{{
                              $t('admin.inbox.livechat.launcher.position.left')
                            }}</SelectItem>
                            <SelectItem value="right">{{
                              $t('admin.inbox.livechat.launcher.position.right')
                            }}</SelectItem>
                          </SelectContent>
                        </Select>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  </FormField>

                  <FormGrid compact>
                    <FormField v-slot="{ componentField }" name="config.launcher.icon_scale">
                      <FormItem>
                        <FormLabel>{{ $t('globals.terms.iconSize') }}</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            placeholder="100"
                            min="40"
                            max="100"
                            v-bind="componentField"
                          />
                        </FormControl>
                        <FormDescription>{{
                          $t('admin.inbox.livechat.launcher.iconScale.description')
                        }}</FormDescription>
                        <FormMessage />
                      </FormItem>
                    </FormField>

                    <FormField v-slot="{ componentField }" name="config.launcher.spacing.side">
                      <FormItem>
                        <FormLabel>{{
                          $t('admin.inbox.livechat.launcher.spacing.side')
                        }}</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            placeholder="20"
                            min="0"
                            max="200"
                            v-bind="componentField"
                          />
                        </FormControl>
                        <FormDescription>{{
                          $t('admin.inbox.livechat.launcher.spacing.side.description')
                        }}</FormDescription>
                        <FormMessage />
                      </FormItem>
                    </FormField>

                    <FormField v-slot="{ componentField }" name="config.launcher.spacing.bottom">
                      <FormItem>
                        <FormLabel>{{
                          $t('admin.inbox.livechat.launcher.spacing.bottom')
                        }}</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            placeholder="20"
                            min="0"
                            max="200"
                            v-bind="componentField"
                          />
                        </FormControl>
                        <FormDescription>{{
                          $t('admin.inbox.livechat.launcher.spacing.bottom.description')
                        }}</FormDescription>
                        <FormMessage />
                      </FormItem>
                    </FormField>
                  </FormGrid>
                </div>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>

        <div v-show="activeTab === 'content'">
          <Accordion type="single" collapsible :model-value="activeSection" class="w-full" @update:model-value="toggleSection">
            <AccordionItem value="messages" data-section="messages">
              <AccordionTrigger class="text-base">{{
                $t('admin.inbox.livechat.tabs.messages')
              }}</AccordionTrigger>
              <AccordionContent force-mount class="space-y-8 pt-2">
                <FormField v-slot="{ componentField }" name="config.greeting_message">
                  <FormItem>
                    <FormLabel>{{ $t('admin.inbox.livechat.greetingMessage') }}</FormLabel>
                    <FormControl>
                      <Textarea
                        v-bind="componentField"
                        :placeholder="$t('placeholders.greetingMessage')"
                        rows="2"
                      />
                    </FormControl>
                    <FormDescription>{{
                      $t('admin.inbox.livechat.greetingMessage.variables')
                    }}</FormDescription>
                    <FormMessage />
                  </FormItem>
                </FormField>

                <FormField v-slot="{ componentField }" name="config.introduction_message">
                  <FormItem>
                    <FormLabel>{{ $t('admin.inbox.livechat.introductionMessage') }}</FormLabel>
                    <FormControl>
                      <Textarea
                        v-bind="componentField"
                        :placeholder="$t('placeholders.introductionMessage')"
                        rows="2"
                      />
                    </FormControl>
                    <FormDescription>{{
                      $t('admin.inbox.livechat.greetingMessage.variables')
                    }}</FormDescription>
                    <FormMessage />
                  </FormItem>
                </FormField>

                <FormField v-slot="{ componentField }" name="config.chat_introduction">
                  <FormItem>
                    <FormLabel>{{ $t('admin.inbox.livechat.chatIntroduction') }}</FormLabel>
                    <FormControl>
                      <Textarea
                        v-bind="componentField"
                        :placeholder="$t('placeholders.chatIntroduction')"
                        rows="2"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                </FormField>
              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="noticeBanner" data-section="noticeBanner">
              <AccordionTrigger class="text-base">{{
                $t('admin.inbox.livechat.noticeBanner')
              }}</AccordionTrigger>
              <AccordionContent force-mount class="space-y-8 pt-2">
                <div class="space-y-4">
                  <FormField
                    v-slot="{ componentField, handleChange }"
                    name="config.notice_banner.enabled"
                  >
                    <FormItem>
                      <SwitchField
                        :title="$t('admin.inbox.livechat.noticeBanner.enabled')"
                        :checked="componentField.modelValue"
                        @update:checked="handleChange"
                      />
                    </FormItem>
                  </FormField>

                  <FormField
                    v-slot="{ componentField }"
                    name="config.notice_banner.text"
                    v-if="form.values.config?.notice_banner?.enabled"
                  >
                    <FormItem>
                      <FormLabel>{{ $t('admin.inbox.livechat.noticeBanner.text') }}</FormLabel>
                      <FormControl>
                        <Textarea
                          v-bind="componentField"
                          :placeholder="$t('placeholders.noticeBannerText')"
                          rows="2"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  </FormField>
                </div>
              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="privacyNotice" data-section="privacyNotice">
              <AccordionTrigger class="text-base">{{
                $t('admin.inbox.livechat.privacyNotice')
              }}</AccordionTrigger>
              <AccordionContent force-mount class="space-y-8 pt-2">
                <div class="space-y-4">
                  <FormField
                    v-slot="{ componentField, handleChange }"
                    name="config.messenger.privacy_notice.enabled"
                  >
                    <FormItem>
                      <SwitchField
                        :title="$t('admin.inbox.livechat.privacyNotice.enabled')"
                        :description="$t('admin.inbox.livechat.privacyNotice.description')"
                        :checked="componentField.modelValue"
                        @update:checked="handleChange"
                      />
                    </FormItem>
                  </FormField>

                  <template v-if="form.values.config?.messenger?.privacy_notice?.enabled">
                    <FormField v-slot="{ componentField }" name="config.messenger.privacy_notice.text">
                      <FormItem>
                        <FormLabel>{{ $t('admin.inbox.livechat.privacyNotice.text') }}</FormLabel>
                        <FormControl>
                          <Input v-bind="componentField" />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    </FormField>
                    <div class="grid grid-cols-2 gap-4">
                      <FormField
                        v-slot="{ componentField }"
                        name="config.messenger.privacy_notice.link_text"
                      >
                        <FormItem>
                          <FormLabel>{{ $t('admin.inbox.livechat.privacyNotice.linkText') }}</FormLabel>
                          <FormControl>
                            <Input v-bind="componentField" />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      </FormField>
                      <FormField v-slot="{ componentField }" name="config.messenger.privacy_notice.url">
                        <FormItem>
                          <FormLabel>{{ $t('admin.inbox.livechat.privacyNotice.url') }}</FormLabel>
                          <FormControl>
                            <Input v-bind="componentField" type="url" placeholder="https://" />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      </FormField>
                    </div>
                  </template>
                </div>
              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="homeApps" data-section="homeApps">
              <AccordionTrigger class="text-base">{{
                $t('globals.terms.homeScreenApp', 2)
              }}</AccordionTrigger>
              <AccordionContent force-mount class="space-y-8 pt-2">
                <div class="space-y-4">
                  <FormField
                    v-slot="{ componentField, handleChange }"
                    name="config.messenger.home_space"
                  >
                    <FormItem>
                      <SwitchField
                        :title="$t('admin.inbox.livechat.homeSpace')"
                        :description="$t('admin.inbox.livechat.homeSpace.description')"
                        :checked="componentField.modelValue"
                        @update:checked="handleChange"
                      />
                    </FormItem>
                  </FormField>
                  <FormField name="config.home_apps">
                    <FormItem>
                      <div class="space-y-3">
                        <Draggable
                          v-model="homeApps"
                          item-key="index"
                          :animation="reducedMotion === 'reduce' ? 0 : 200"
                          handle=".drag-handle"
                          :force-fallback="true"
                          fallback-on-body
                          :fallback-tolerance="3"
                          ghost-class="drag-ghost"
                          class="space-y-3"
                          @change="updateHomeApps"
                        >
                          <template #item="{ element: item, index }">
                            <div class="flex min-w-0 items-start gap-2 rounded-lg border p-3">
                              <div
                                class="drag-handle shrink-0 cursor-move text-muted-foreground pt-2"
                              >
                                <IconDragIndicator class="w-4 h-4" />
                              </div>
                              <div class="min-w-0 flex-1">
                                <div class="text-xs text-muted-foreground mb-2">
                                  {{ homeAppLabel(item.type) }}
                                </div>
                                <p
                                  v-if="item.type === 'help'"
                                  class="ui-description"
                                >
                                  {{ $t('widget.helpHomeAppHint') }}
                                </p>
                                <div
                                  v-else-if="item.type === 'announcement'"
                                  class="flex flex-col gap-2"
                                >
                                  <Input
                                    v-model="item.title"
                                    :placeholder="$t('globals.terms.title')"
                                    @change="updateHomeApps"
                                  />
                                  <Textarea
                                    v-model="item.description"
                                    :placeholder="$t('globals.terms.description')"
                                    rows="6"
                                    @change="updateHomeApps"
                                  />
                                  <FormGrid compact class="gap-2">
                                    <ImageUrlInput
                                      v-model="item.image_url"
                                      :placeholder="$t('globals.messages.coverImageUrl')"
                                      @change="updateHomeApps"
                                      @uploaded="updateHomeApps"
                                    />
                                    <Input
                                      v-model="item.url"
                                      type="url"
                                      :placeholder="$t('globals.messages.linkUrl')"
                                      @change="updateHomeApps"
                                    />
                                  </FormGrid>
                                </div>
                                <FormGrid
                                  v-else-if="item.type === 'external_link'"
                                  compact
                                  class="gap-2"
                                >
                                  <Input
                                    v-model="item.text"
                                    :placeholder="$t('placeholders.linkText')"
                                    @change="updateHomeApps"
                                  />
                                  <Input
                                    v-model="item.url"
                                    placeholder="https://example.com"
                                    @change="updateHomeApps"
                                  />
                                </FormGrid>
                              </div>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                class="shrink-0"
                                :aria-label="$t('globals.terms.remove')"
                                @click="removeHomeApp(index)"
                              >
                                <IconClose aria-hidden="true" />
                              </Button>
                            </div>
                          </template>
                        </Draggable>

                        <div class="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            @click="addHomeApp('announcement')"
                          >
                            <IconAdd />
                            {{ $t('globals.messages.addAnnouncement') }}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            @click="addHomeApp('external_link')"
                          >
                            <IconAdd />
                            {{ $t('globals.messages.addExternalLink') }}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            :disabled="!form.values.config.help?.help_center_id || hasHelpHomeApp"
                            @click="addHomeApp('help')"
                          >
                            <IconAdd />
                            {{ $t('widget.addHelpHomeApp') }}
                          </Button>
                        </div>
                        <p
                          v-if="!form.values.config.help?.help_center_id"
                          class="text-xs text-muted-foreground"
                        >
                          {{ $t('widget.helpHomeAppRequiresCenter') }}
                        </p>
                        <p
                          v-if="showHomeAppsError && incompleteHomeApps"
                          role="alert"
                          class="text-sm text-destructive flex items-start gap-1.5"
                        >
                          <IconWarning class="size-4 shrink-0 mt-0.5" />
                          <span>{{ $t('admin.inbox.livechat.homeApps.incomplete') }}</span>
                        </p>
                      </div>
                      <FormMessage />
                    </FormItem>
                  </FormField>
                </div>
              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="help" data-section="help">
              <AccordionTrigger class="text-base">{{
                $t('globals.terms.helpCenter', 1)
              }}</AccordionTrigger>
              <AccordionContent force-mount class="space-y-8 pt-2">
                <WidgetHelpConfig
                  :model-value="form.values.config.help"
                  :centers="helpCenters"
                  :articles="helpArticles"
                  :failed="helpFailed"
                  @update:model-value="form.setFieldValue('config.help', $event, false)"
                />
                <p
                  v-if="Object.keys(form.errors.value).some((key) => key.startsWith('config.help'))"
                  role="alert"
                  class="text-sm text-destructive"
                >
                  {{ $t('validation.invalidValue') }}
                </p>
              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="campaigns" data-section="campaigns">
              <AccordionTrigger class="text-base">
                {{ $t('globals.terms.proactiveMessage', 2) }}
              </AccordionTrigger>
              <AccordionContent force-mount class="space-y-8 pt-2">
                <WidgetCampaigns
                  ref="campaignsRef"
                  :model-value="form.values.config.campaigns || []"
                  :inbox-id="initialValues.id || 0"
                  :brand-name="form.values.config.brand_name || ''"
                  :cooldown="form.values.config.campaign_cooldown ?? '24h'"
                  :show-errors="showCampaignErrors"
                  @update:model-value="updateCampaigns"
                  @update:cooldown="updateCampaignCooldown"
                  @update:preview="previewCampaign = $event"
                />
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>

        <div v-show="activeTab === 'conversations'">
          <Accordion type="single" collapsible :model-value="activeSection" class="w-full" @update:model-value="toggleSection">
            <AccordionItem value="features" data-section="features">
              <AccordionTrigger class="text-base">{{
                $t('globals.terms.features')
              }}</AccordionTrigger>
              <AccordionContent force-mount class="space-y-8 pt-2">
                <div class="space-y-4">
                  <div class="space-y-3">
                    <FormField
                      v-slot="{ componentField, handleChange }"
                      name="config.features.file_upload"
                    >
                      <FormItem>
                        <SwitchField
                          :title="$t('admin.inbox.livechat.features.fileUpload')"
                          :description="$t('admin.inbox.livechat.features.fileUpload.description')"
                          :checked="componentField.modelValue"
                          @update:checked="handleChange"
                        />
                      </FormItem>
                    </FormField>

                    <FormField
                      v-slot="{ componentField, handleChange }"
                      name="config.features.emoji"
                    >
                      <FormItem>
                        <SwitchField
                          :title="$t('admin.inbox.livechat.features.emoji')"
                          :description="$t('admin.inbox.livechat.features.emoji.description')"
                          :checked="componentField.modelValue"
                          @update:checked="handleChange"
                        />
                      </FormItem>
                    </FormField>

                    <FormField
                      v-slot="{ componentField, handleChange }"
                      name="config.features.transcript"
                    >
                      <FormItem>
                        <SwitchField
                          :title="$t('conversation.downloadTranscript')"
                          :checked="componentField.modelValue"
                          @update:checked="handleChange"
                        />
                      </FormItem>
                    </FormField>

                    <FormField v-slot="{ componentField, handleChange }" name="config.messenger.sound">
                      <FormItem>
                        <SwitchField
                          :title="$t('admin.inbox.livechat.features.sound')"
                          :description="$t('admin.inbox.livechat.features.sound.description')"
                          :checked="componentField.modelValue"
                          @update:checked="handleChange"
                        />
                      </FormItem>
                    </FormField>
                  </div>
                </div>
              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="officeHours" data-section="officeHours">
              <AccordionTrigger class="text-base">{{
                $t('admin.inbox.livechat.officeHours')
              }}</AccordionTrigger>
              <AccordionContent force-mount class="space-y-8 pt-2">
                <div class="space-y-4">
                  <FormField
                    v-slot="{ componentField, handleChange }"
                    name="config.show_office_hours_in_chat"
                  >
                    <FormItem>
                      <SwitchField
                        :title="$t('admin.inbox.livechat.showOfficeHoursInChat')"
                        :description="$t('admin.inbox.livechat.showOfficeHoursInChat.description')"
                        :checked="componentField.modelValue"
                        @update:checked="(shown) => showOfficeHours(shown, handleChange)"
                      />
                    </FormItem>
                  </FormField>

                  <FormField
                    v-slot="{ componentField, handleChange }"
                    name="config.show_office_hours_after_assignment"
                  >
                    <FormItem>
                      <SwitchField
                        :title="$t('admin.inbox.livechat.showOfficeHoursAfterAssignment')"
                        :description="
                          $t('admin.inbox.livechat.showOfficeHoursAfterAssignment.description')
                        "
                        :checked="componentField.modelValue"
                        :disabled="!form.values.config.show_office_hours_in_chat"
                        @update:checked="handleChange"
                      />
                    </FormItem>
                  </FormField>

                  <FormField
                    v-if="form.values.config.show_office_hours_in_chat"
                    v-slot="{ componentField }"
                    name="config.chat_reply_expectation_message"
                  >
                    <FormItem>
                      <FormLabel>{{
                        $t('admin.inbox.livechat.chatReplyExpectationMessage')
                      }}</FormLabel>
                      <FormControl>
                        <Input type="text" v-bind="componentField" />
                      </FormControl>
                      <FormDescription>
                        {{ $t('admin.inbox.livechat.chatReplyExpectationMessage.description') }}
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  </FormField>
                </div>
              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="prechat" data-section="prechat">
              <AccordionTrigger class="text-base">{{
                $t('admin.inbox.livechat.tabs.prechat')
              }}</AccordionTrigger>
              <AccordionContent force-mount class="space-y-8 pt-2">
                <PreChatFormConfig v-model="prechatConfig" />
              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="users" data-section="users">
              <AccordionTrigger class="text-base">{{ $t('globals.terms.users') }}</AccordionTrigger>
              <AccordionContent force-mount class="space-y-8 pt-2">
                <Tabs :model-value="selectedUserTab" @update:model-value="selectedUserTab = $event">
                  <AdminToolbar>
                    <template #left>
                      <TabsList variant="track">
                        <TabsTrigger value="visitors">
                          {{ $t('admin.inbox.livechat.userSettings.visitors') }}
                        </TabsTrigger>
                        <TabsTrigger value="users">
                          {{ $t('globals.terms.users') }}
                        </TabsTrigger>
                      </TabsList>
                    </template>
                  </AdminToolbar>

                  <div class="space-y-4 mt-4">
                    <div
                      v-show="selectedUserTab === 'visitors'"
                      data-audience="visitors"
                      class="space-y-4"
                    >
                      <FormField
                        v-slot="{ componentField }"
                        name="config.visitors.start_conversation_button_text"
                      >
                        <FormItem>
                          <FormLabel>{{
                            $t('admin.inbox.livechat.startConversationButtonText')
                          }}</FormLabel>
                          <FormControl>
                            <Input
                              v-bind="componentField"
                              :placeholder="$t('placeholders.startConversation')"
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      </FormField>

                      <FormField v-slot="{ componentField }" name="config.visitors.quick_replies">
                        <FormItem>
                          <FormLabel>{{ $t('globals.terms.quickReply', 2) }}</FormLabel>
                          <FormControl>
                            <Textarea
                              v-bind="componentField"
                              :placeholder="$t('admin.inbox.livechat.quickReplies.placeholder')"
                              rows="6"
                            />
                          </FormControl>
                          <FormDescription>{{
                            $t('admin.inbox.livechat.quickReplies.description')
                          }}</FormDescription>
                          <FormMessage />
                        </FormItem>
                      </FormField>

                      <FormField
                        v-slot="{ componentField, handleChange }"
                        name="config.visitors.direct_to_conversation"
                      >
                        <FormItem>
                          <SwitchField
                            :title="$t('admin.inbox.livechat.directToConversation')"
                            :description="
                              $t('admin.inbox.livechat.directToConversation.description')
                            "
                            :checked="componentField.modelValue"
                            @update:checked="handleChange"
                          />
                        </FormItem>
                      </FormField>

                      <FormField
                        v-slot="{ componentField, handleChange }"
                        name="config.visitors.allow_start_conversation"
                      >
                        <FormItem>
                          <SwitchField
                            :title="$t('admin.inbox.livechat.allowStartConversation')"
                            :description="
                              $t('admin.inbox.livechat.allowStartConversation.visitors.description')
                            "
                            :checked="componentField.modelValue"
                            @update:checked="handleChange"
                          />
                        </FormItem>
                      </FormField>

                      <FormField
                        v-slot="{ componentField, handleChange }"
                        name="config.visitors.prevent_multiple_conversations"
                      >
                        <FormItem>
                          <SwitchField
                            :title="$t('admin.inbox.livechat.preventMultipleConversations')"
                            :description="
                              $t(
                                'admin.inbox.livechat.preventMultipleConversations.visitors.description'
                              )
                            "
                            :checked="componentField.modelValue"
                            @update:checked="handleChange"
                          />
                        </FormItem>
                      </FormField>

                      <FormField
                        v-slot="{ componentField, handleChange }"
                        name="config.visitors.prevent_reply_to_closed_conversation"
                      >
                        <FormItem>
                          <SwitchField
                            :title="$t('admin.inbox.livechat.preventReplyToClosedConversation')"
                            :description="
                              $t(
                                'admin.inbox.livechat.preventReplyToClosedConversation.description'
                              )
                            "
                            :checked="componentField.modelValue"
                            @update:checked="handleChange"
                          />
                        </FormItem>
                      </FormField>
                    </div>

                    <div
                      v-show="selectedUserTab === 'users'"
                      data-audience="users"
                      class="space-y-4"
                    >
                      <FormField
                        v-slot="{ componentField }"
                        name="config.users.start_conversation_button_text"
                      >
                        <FormItem>
                          <FormLabel>{{
                            $t('admin.inbox.livechat.startConversationButtonText')
                          }}</FormLabel>
                          <FormControl>
                            <Input
                              v-bind="componentField"
                              :placeholder="$t('placeholders.startConversation')"
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      </FormField>

                      <FormField v-slot="{ componentField }" name="config.users.quick_replies">
                        <FormItem>
                          <FormLabel>{{ $t('globals.terms.quickReply', 2) }}</FormLabel>
                          <FormControl>
                            <Textarea
                              v-bind="componentField"
                              :placeholder="$t('admin.inbox.livechat.quickReplies.placeholder')"
                              rows="6"
                            />
                          </FormControl>
                          <FormDescription>{{
                            $t('admin.inbox.livechat.quickReplies.description')
                          }}</FormDescription>
                          <FormMessage />
                        </FormItem>
                      </FormField>

                      <FormField
                        v-slot="{ componentField, handleChange }"
                        name="config.users.direct_to_conversation"
                      >
                        <FormItem>
                          <SwitchField
                            :title="$t('admin.inbox.livechat.directToConversation')"
                            :description="
                              $t('admin.inbox.livechat.directToConversation.description')
                            "
                            :checked="componentField.modelValue"
                            @update:checked="handleChange"
                          />
                        </FormItem>
                      </FormField>

                      <FormField
                        v-slot="{ componentField, handleChange }"
                        name="config.users.allow_start_conversation"
                      >
                        <FormItem>
                          <SwitchField
                            :title="$t('admin.inbox.livechat.allowStartConversation')"
                            :description="
                              $t('admin.inbox.livechat.allowStartConversation.users.description')
                            "
                            :checked="componentField.modelValue"
                            @update:checked="handleChange"
                          />
                        </FormItem>
                      </FormField>

                      <FormField
                        v-slot="{ componentField, handleChange }"
                        name="config.users.prevent_multiple_conversations"
                      >
                        <FormItem>
                          <SwitchField
                            :title="$t('admin.inbox.livechat.preventMultipleConversations')"
                            :description="
                              $t(
                                'admin.inbox.livechat.preventMultipleConversations.users.description'
                              )
                            "
                            :checked="componentField.modelValue"
                            @update:checked="handleChange"
                          />
                        </FormItem>
                      </FormField>

                      <FormField
                        v-slot="{ componentField, handleChange }"
                        name="config.users.prevent_reply_to_closed_conversation"
                      >
                        <FormItem>
                          <SwitchField
                            :title="$t('admin.inbox.livechat.preventReplyToClosedConversation')"
                            :description="
                              $t(
                                'admin.inbox.livechat.preventReplyToClosedConversation.description'
                              )
                            "
                            :checked="componentField.modelValue"
                            @update:checked="handleChange"
                          />
                        </FormItem>
                      </FormField>
                    </div>
                  </div>
                </Tabs>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>

        <div v-show="activeTab === 'setup'">
          <Accordion type="single" collapsible :model-value="activeSection" class="w-full" @update:model-value="toggleSection">
            <AccordionItem value="installation" data-section="installation">
              <AccordionTrigger class="text-base">{{
                $t('admin.inbox.livechat.tabs.installation')
              }}</AccordionTrigger>
              <AccordionContent force-mount class="space-y-8 pt-2">
                <div class="space-y-4">
                  <ol class="text-sm space-y-2 list-decimal list-inside text-muted-foreground">
                    <li>{{ $t('admin.inbox.livechat.installation.instructions.step1') }}</li>
                    <li>{{ $t('admin.inbox.livechat.installation.instructions.step2') }}</li>
                  </ol>
                </div>

                <div class="relative">
                  <CodeEditor :modelValue="integrationSnippet" language="html" :readOnly="true" />
                  <CopyButton :text="integrationSnippet" class="absolute top-3 right-3" />
                </div>
              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="identity" data-section="identity">
              <AccordionTrigger class="text-base">{{
                $t('admin.inbox.livechat.installation.identity.title')
              }}</AccordionTrigger>
              <AccordionContent force-mount class="space-y-8 pt-2">
                <div class="space-y-4">
                  <div class="space-y-1">
                    <p class="ui-description">
                      {{ $t('admin.inbox.livechat.installation.identity.description') }}
                    </p>
                    <p class="ui-description">
                      {{ $t('admin.inbox.livechat.installation.identity.howItWorks') }}
                    </p>
                  </div>

                  <div class="relative">
                    <CodeEditor
                      :modelValue="jwtPayloadExample"
                      language="javascript"
                      :readOnly="true"
                    />
                    <CopyButton :text="jwtPayloadExample" class="absolute top-3 right-3" />
                  </div>

                  <p class="ui-description">
                    {{ $t('admin.inbox.livechat.installation.identity.addJwt') }}
                  </p>

                  <div class="relative">
                    <CodeEditor
                      :modelValue="authenticatedIntegrationSnippet"
                      language="html"
                      :readOnly="true"
                    />
                    <CopyButton
                      :text="authenticatedIntegrationSnippet"
                      class="absolute top-3 right-3"
                    />
                  </div>

                  <p class="text-sm text-destructive flex items-center gap-1.5">
                    <IconWarning class="size-4 shrink-0" />
                    {{ $t('admin.inbox.livechat.installation.identity.secretWarning') }}
                  </p>
                </div>
              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="jsApi" data-section="jsApi">
              <AccordionTrigger class="text-base">{{
                $t('admin.inbox.livechat.installation.jsApi.title')
              }}</AccordionTrigger>
              <AccordionContent force-mount class="space-y-8 pt-2">
                <div class="space-y-4">
                  <p class="ui-description">
                    {{ $t('admin.inbox.livechat.installation.jsApi.description') }}
                  </p>

                  <div class="relative">
                    <CodeEditor :modelValue="jsApiSnippet" language="javascript" :readOnly="true" />
                    <CopyButton :text="jsApiSnippet" class="absolute top-3 right-3" />
                  </div>
                </div>
              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="security" data-section="security">
              <AccordionTrigger class="text-base">{{
                $t('globals.terms.security')
              }}</AccordionTrigger>
              <AccordionContent force-mount class="space-y-8 pt-2">
                <FormGrid>
                  <FormField v-slot="{ componentField }" name="secret">
                    <FormItem>
                      <FormLabel>{{ $t('admin.inbox.livechat.secretKey') }}</FormLabel>
                      <FormControl>
                        <Input type="password" v-bind="componentField" />
                      </FormControl>
                      <FormDescription>{{
                        $t('admin.inbox.livechat.secretKey.description')
                      }}</FormDescription>
                      <FormMessage />
                      <p
                        v-if="weakSecret"
                        :class="HINT_CLASS"
                      >
                        <IconWarning class="size-4 shrink-0 mt-0.5" />
                        <span>{{ $t('admin.inbox.livechat.secretKey.weak') }}</span>
                      </p>
                    </FormItem>
                  </FormField>

                  <FormField v-slot="{ componentField }" name="config.session_duration">
                    <FormItem>
                      <FormLabel>{{ $t('admin.inbox.livechat.sessionDuration.label') }}</FormLabel>
                      <FormControl>
                        <Input type="text" placeholder="10h" v-bind="componentField" />
                      </FormControl>
                      <FormDescription>{{
                        $t('admin.inbox.livechat.sessionDuration.description')
                      }}</FormDescription>
                      <FormMessage />
                    </FormItem>
                  </FormField>
                </FormGrid>

                <FormGrid>
                  <FormField v-slot="{ componentField }" name="config.trusted_domains">
                    <FormItem>
                      <FormLabel>{{ $t('admin.inbox.livechat.trustedDomains.list') }}</FormLabel>
                      <FormControl>
                        <Textarea
                          v-bind="componentField"
                          placeholder="example.com&#10;*.example.com&#10;another-domain.com"
                          rows="4"
                        />
                      </FormControl>
                      <FormDescription>{{
                        $t('admin.inbox.livechat.trustedDomains.description')
                      }}</FormDescription>
                      <FormMessage />
                    </FormItem>
                  </FormField>

                  <FormField v-slot="{ componentField }" name="config.blocked_ips">
                    <FormItem>
                      <FormLabel>{{ $t('admin.inbox.livechat.blockedIPs.list') }}</FormLabel>
                      <FormControl>
                        <Textarea
                          v-bind="componentField"
                          placeholder="192.168.1.0/24&#10;10.0.0.1&#10;2001:db8::/32"
                          rows="4"
                        />
                      </FormControl>
                      <FormDescription>{{
                        $t('admin.inbox.livechat.blockedIPs.description')
                      }}</FormDescription>
                      <FormMessage />
                    </FormItem>
                  </FormField>
                </FormGrid>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>
      </div>
    </Tabs>

    <Button type="submit" :is-loading="isLoading" :disabled="isLoading">
      {{ submitLabel }}
    </Button>
  </form>
</template>

<script setup>
import ImageUrlInput from '@/components/ImageUrlInput.vue'
const HINT_CLASS = '!mt-2 text-muted-foreground text-xs flex items-start gap-1.5'

import AdminToolbar from '@main/layouts/admin/AdminToolbar.vue'
import FormGrid from '@shared-ui/components/FormGrid.vue'
import { usePreferredReducedMotion } from '@vueuse/core'
import { watch, computed, ref, inject, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { useForm } from 'vee-validate'
import { keepInPlace, revealFormError } from '@shared-ui/utils/inView'
import { toTypedSchema } from '@vee-validate/zod'
import {
  createFormSchema,
  defaultWidgetHelp,
  normalizeAudienceConfig,
  normalizePrechatConfig
} from './livechatFormSchema.js'
import WidgetHelpConfig from './WidgetHelpConfig.vue'
import { useHelpCenterArticles } from './useHelpCenterArticles.js'
import WidgetCampaigns from './WidgetCampaigns.vue'
import { useInboxStore } from '@/stores/inbox'
import api from '@/api'
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  FormDescription
} from '@shared-ui/components/ui/form'
import { Input } from '@shared-ui/components/ui/input'
import { Textarea } from '@shared-ui/components/ui/textarea'
import SwitchField from '@shared-ui/components/SwitchField.vue'
import { Button } from '@shared-ui/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@shared-ui/components/ui/select'
import { Tabs, TabsList, TabsTrigger } from '@shared-ui/components/ui/tabs'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger
} from '@shared-ui/components/ui/accordion'
import { RadioGroup, RadioGroupItem } from '@shared-ui/components/ui/radio-group'
import { Label } from '@shared-ui/components/ui/label'
import IconAdd from '~icons/material-symbols/add-outline-rounded'
import IconClose from '~icons/material-symbols/close-outline-rounded'
import IconDarkMode from '~icons/material-symbols/dark-mode-outline-rounded'
import IconDragIndicator from '~icons/material-symbols/drag-indicator-outline-rounded'
import IconLightMode from '~icons/material-symbols/light-mode-outline-rounded'
import IconLightbulb from '~icons/material-symbols/lightbulb-outline-rounded'
import IconWarning from '~icons/material-symbols/warning-outline-rounded'
import Draggable from 'vuedraggable'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import PreChatFormConfig, { getDefaultPrechatFields } from './PreChatFormConfig.vue'
import { useAppSettingsStore } from '@/stores/appSettings'
import { useEmitter } from '@/composables/useEmitter'
import { EMITTER_EVENTS } from '@/constants/emitterEvents'
import CopyButton from '@/components/button/CopyButton.vue'
import CodeEditor from '@/components/editor/CodeEditor.vue'
import { contrastRatio } from '@shared-ui/utils/color'

// Warn only when a color is nearly indistinguishable from what it sits on; merely-low
// (but perceptible) contrast is left to the user's judgment, so this sits below WCAG's 3.
const MIN_CONTRAST = 2
const HEX_COLOR = /^#([0-9a-f]{6}|[0-9a-f]{3})$/i
// Widget page background shown when no explicit header color is set (mirrors --background in main.scss).
const WIDGET_BG = { light: '#ffffff', dark: '#1a1a1e' }
// In lower case, as the browser's colour field gives them back.
const DEFAULT_COLOR = '#1daa61'
const DEFAULT_GRADIENT_END = '#15603e'
const DEFAULT_LAUNCHER_ICON_SCALE = 100
const MASKED_SECRET = '••••••••••'

const TABS = ['general', 'appearance', 'content', 'conversations', 'setup']

const SECTION_TAB = {
  basics: 'general',
  continuity: 'general',
  appearance: 'appearance',
  branding: 'appearance',
  launcher: 'appearance',
  messages: 'content',
  noticeBanner: 'content',
  privacyNotice: 'content',
  homeApps: 'content',
  help: 'content',
  campaigns: 'content',
  features: 'conversations',
  officeHours: 'conversations',
  prechat: 'conversations',
  users: 'conversations',
  installation: 'setup',
  identity: 'setup',
  jsApi: 'setup',
  security: 'setup'
}

const LEGACY_TAB_SECTION = {
  appearance: 'branding',
  messages: 'messages',
  features: 'features',
  campaigns: 'campaigns',
  help: 'help',
  prechat: 'prechat',
  users: 'users',
  security: 'security',
  installation: 'installation'
}

// Ordered: specific prefixes before the general-tab fallbacks.
const FIELD_SECTION = [
  ['config.help', 'help'],
  ['config.campaign', 'campaigns'],
  ['config.branding', 'branding'],
  ['config.theme', 'appearance'],
  ['config.launcher', 'launcher'],
  ['config.home_apps', 'homeApps'],
  ['config.notice_banner', 'noticeBanner'],
  ['config.messenger.privacy_notice', 'privacyNotice'],
  ['config.messenger.home_space', 'homeApps'],
  ['config.messenger.sound', 'features'],
  ['config.messenger', 'appearance'],
  ['config.greeting_message', 'messages'],
  ['config.introduction_message', 'messages'],
  ['config.chat_introduction', 'messages'],
  ['config.chat_reply_expectation_message', 'officeHours'],
  ['config.features', 'features'],
  ['config.prechat_form', 'prechat'],
  ['config.visitors', 'users'],
  ['config.users', 'users'],
  ['config.session_duration', 'security'],
  ['config.trusted_domains', 'security'],
  ['config.blocked_ips', 'security'],
  ['secret', 'security'],
  ['config.continuity', 'continuity'],
  ['config.brand_name', 'basics'],
  ['config.fictitious_agents', 'basics'],
  ['config.website_url', 'basics'],
  ['config.language', 'basics'],
  ['name', 'basics']
]

const reducedMotion = usePreferredReducedMotion()

const props = defineProps({
  initialValues: {
    type: Object,
    default: () => ({})
  },
  availableLanguages: {
    type: Array,
    default: () => []
  },
  submitForm: {
    type: Function,
    required: true
  },
  submitLabel: {
    type: String,
    default: ''
  },
  isNewForm: {
    type: Boolean,
    default: false
  },
  isLoading: {
    type: Boolean,
    default: false
  }
})

const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const legacySection = LEGACY_TAB_SECTION[route.query.tab]
const activeTab = ref(
  TABS.includes(route.query.tab) ? route.query.tab : SECTION_TAB[legacySection] || 'general'
)
const activeSection = ref(legacySection || '')
watch(activeTab, (tab) => router.replace({ query: { ...route.query, tab } }))

const formEl = ref(null)
const toggleSection = (section) =>
  keepInPlace(formEl.value?.querySelector(`[data-section="${section}"]`), () => {
    activeSection.value = section
  })

const openSection = (section) => {
  activeTab.value = SECTION_TAB[section]
  activeSection.value = section
}
const selectedUserTab = ref('visitors')
const homeApps = ref([])
const prechatConfig = ref({
  enabled: false,
  handoff_only: false,
  title: '',
  fields: getDefaultPrechatFields(),
  visitors: {
    enabled: true,
    title: '',
    fields: getDefaultPrechatFields()
  },
  users: {
    enabled: true,
    title: '',
    fields: getDefaultPrechatFields()
  }
})

const inboxStore = useInboxStore()
const appSettingsStore = useAppSettingsStore()
const emitter = useEmitter()

const emailInboxes = computed(() =>
  inboxStore.inboxes.filter((inbox) => inbox.channel === 'email' && inbox.enabled)
)

const baseUrl = computed(() => {
  return appSettingsStore.settings?.['app.root_url'] || window.location.origin
})

const inboxUUID = computed(() => props.initialValues?.uuid || '<INBOX_UUID>')

const integrationSnippet = computed(() => {
  return `<script>
  window.LibredeskSettings = {
    baseURL: '${baseUrl.value}',
    inboxID: '${inboxUUID.value}'
  };
<\/script>
<script async src="${baseUrl.value}/widget.js"><\/script>`
})

const jwtPayloadExample = computed(() => {
  return `{
  "external_user_id": "your_app_user_123",    // Required: Your system's unique user ID
  "email": "user@example.com",                // Required: User's email
  "first_name": "John",                       // Required: User's first name
  "last_name": "Doe",                         // Optional: User's last name
  "phone_number": "9876543210",                // Optional: User's phone number (e.g. "199999999999")
  "phone_number_country_code": "IN",          // Optional: ISO 3166-1 alpha-2 country code (e.g. "IN", "US")
  "exp": 1735689600,                          // Required: Expiration time (Unix timestamp in seconds)
  "contact_custom_attributes": {              // Optional: Contact-level attributes
    "plan": "premium",
    "company": "Acme Inc"
  }
}`
})

const authenticatedIntegrationSnippet = computed(() => {
  return `<script>
  window.LibredeskSettings = {
    baseURL: '${baseUrl.value}',
    inboxID: '${inboxUUID.value}',
    userJWT: 'YOUR_SIGNED_JWT_TOKEN_HERE' // Generated by your server
  };
<\/script>
<script async src="${baseUrl.value}/widget.js"><\/script>`
})

const jsApiSnippet = computed(() => {
  return `window.Libredesk.show();
window.Libredesk.hide();
window.Libredesk.toggle();
window.Libredesk.isVisible();

window.Libredesk.setLanguage('${locale.value}');
window.Libredesk.trackEvent('checkout_started');

window.Libredesk.setUser('SIGNED_JWT_TOKEN');
window.Libredesk.logout();

window.Libredesk.onShow(function() {});
window.Libredesk.onHide(function() {});
window.Libredesk.onUnreadCountChange(function(count) {});

window.Libredesk.destroy();`
})

// Font choices for the messenger; Inter and Geist are bundled with Libredesk.
const MESSENGER_FONTS = [
  { value: 'system', label: 'admin.inbox.livechat.font.system', stack: 'system-ui, sans-serif' },
  { value: 'inter', label: 'admin.inbox.livechat.font.inter', stack: "'Inter', sans-serif" },
  { value: 'geist', label: 'admin.inbox.livechat.font.geist', stack: "'Geist', sans-serif" }
]

function defaultMessenger() {
  return {
    font: 'system',
    show_team_avatars: false,
    sound: true,
    home_space: true,
    privacy_notice: {
      enabled: false,
      text: t('admin.inbox.livechat.default.privacyNoticeText'),
      link_text: t('admin.inbox.livechat.default.privacyNoticeLinkText'),
      url: ''
    }
  }
}

// Fills the messenger options an inbox saved before they existed; sound and home_space are on unless turned off.
function normalizeMessenger(messenger = {}) {
  const defaults = defaultMessenger()
  return {
    ...defaults,
    ...messenger,
    font: messenger.font || defaults.font,
    sound: messenger.sound !== false,
    home_space: messenger.home_space !== false,
    privacy_notice: { ...defaults.privacy_notice, ...messenger.privacy_notice }
  }
}

// Both modes start from the same branding; each can then be edited on its own.
function defaultBranding() {
  return {
    colors: { primary: DEFAULT_COLOR },
    logo_url: '',
    launcher: { logo_url: '', color: '#000000' },
    // The home header starts in the primary colour with white text, fading into the page.
    home_screen: {
      header_text_color: 'white',
      background: {
        type: 'solid',
        color: DEFAULT_COLOR,
        gradient_start: DEFAULT_COLOR,
        gradient_end: DEFAULT_GRADIENT_END,
        image_url: ''
      },
      fade_background: true
    }
  }
}

const form = useForm({
  validationSchema: toTypedSchema(createFormSchema(t)),
  initialValues: {
    name: '',
    enabled: true,
    secret: '',
    csat_enabled: false,
    prompt_tags_on_reply: false,
    linked_email_inbox_id: null,
    config: {
      help: defaultWidgetHelp(),
      campaigns: [],
      campaign_cooldown: '24h',
      brand_name: '',
      fictitious_agents: { enabled: false, count: 3 },
      website_url: '',
      theme: 'light',
      show_powered_by: true,
      language: locale.value,
      fallback_language: locale.value,
      branding: {
        light: defaultBranding('light'),
        dark: defaultBranding('dark')
      },
      launcher: {
        position: 'right',
        icon_scale: DEFAULT_LAUNCHER_ICON_SCALE,
        spacing: {
          side: 20,
          bottom: 20
        }
      },
      greeting_message: t('admin.inbox.livechat.default.greetingMessage'),
      introduction_message: t('admin.inbox.livechat.default.introductionMessage'),
      chat_introduction: t('admin.inbox.livechat.default.chatIntroduction'),
      show_office_hours_in_chat: false,
      show_office_hours_after_assignment: false,
      chat_reply_expectation_message: t('admin.inbox.livechat.default.replyExpectation'),
      notice_banner: {
        enabled: false,
        text: t('admin.inbox.livechat.default.noticeBanner')
      },
      features: {
        transcript: props.isNewForm,
        file_upload: true,
        emoji: true
      },
      continuity: {
        offline_threshold: '10m',
        max_messages_per_email: 10,
        min_email_interval: '15m'
      },
      session_duration: '10h',
      direct_to_conversation: false,
      trusted_domains: '',
      blocked_ips: '',
      home_apps: [],
      messenger: defaultMessenger(),
      visitors: {
        start_conversation_button_text: t('admin.inbox.livechat.default.startConversation'),
        allow_start_conversation: true,
        prevent_multiple_conversations: false,
        prevent_reply_to_closed_conversation: false,
        quick_replies: '',
        direct_to_conversation: false
      },
      users: {
        start_conversation_button_text: t('admin.inbox.livechat.default.startConversation'),
        allow_start_conversation: true,
        prevent_multiple_conversations: false,
        prevent_reply_to_closed_conversation: false,
        quick_replies: '',
        direct_to_conversation: false
      },
      prechat_form: {
        enabled: false,
        handoff_only: false,
        title: '',
        fields: getDefaultPrechatFields(),
        visitors: {
          enabled: true,
          title: '',
          fields: getDefaultPrechatFields()
        },
        users: {
          enabled: true,
          title: '',
          fields: getDefaultPrechatFields()
        }
      }
    }
  }
})

const submitLabel = computed(() => {
  return (
    props.submitLabel ||
    (props.isNewForm ? t('globals.messages.create') : t('globals.messages.save'))
  )
})

const theme = computed(() => form.values.config?.theme || 'light')
const editingTheme = inject('livechatPreviewTheme', ref('light'))
const brandingPath = computed(() => `config.branding.${editingTheme.value}`)
const activeBranding = computed(() => form.values.config?.branding?.[editingTheme.value])
const activeBackgroundType = computed(() => activeBranding.value?.home_screen?.background?.type)

// A forced theme renders one branding half, so that is the half to edit.
watch(
  theme,
  (value) => {
    editingTheme.value = value === 'dark' ? 'dark' : 'light'
    if (value !== 'light' && !form.values.config?.branding?.dark) {
      form.setFieldValue('config.branding.dark', defaultBranding('dark'), false)
    }
  },
  { immediate: true }
)

const lowHeaderContrast = computed(() => {
  const hs = activeBranding.value?.home_screen
  if (!hs?.background) return false

  const textColor = hs.header_text_color === 'black' ? '#000000' : '#ffffff'
  const pageBg = WIDGET_BG[editingTheme.value]
  // An empty/unset color renders the widget's page background, so measure against that.
  const isLow = (bg) => HEX_COLOR.test(bg) && contrastRatio(textColor, bg) < MIN_CONTRAST

  switch (hs.background.type) {
    case 'solid':
      return isLow(hs.background.color || pageBg)
    case 'gradient':
      return isLow(hs.background.gradient_start) || isLow(hs.background.gradient_end)
    default:
      return false
  }
})

// Primary is used as a fill (buttons, message bubbles, badges) over the widget background,
// so warn if it blends into the background of the configured light/dark mode.
const lowPrimaryContrast = computed(() => {
  const primary = activeBranding.value?.colors?.primary
  if (!HEX_COLOR.test(primary)) return false
  return contrastRatio(primary, WIDGET_BG[editingTheme.value]) < MIN_CONTRAST
})

// Advisory only: a short secret weakens HS256 JWT signing. Not enforced, since a hard
// minimum would force rotating existing secrets and break live integrations.
const weakSecret = computed(() => {
  const s = form.values.secret
  return typeof s === 'string' && s !== MASKED_SECRET && s.length > 0 && s.length < 32
})

const helpCenters = ref([])
const helpCenterID = computed(() => form.values.config?.help?.help_center_id || 0)
const {
  tree: helpTree,
  articles: helpArticles,
  failed: helpFailed
} = useHelpCenterArticles(helpCenterID)

// The campaign the admin is editing, mirrored in the preview as an invitation card.
const previewCampaign = ref(null)
const campaignsRef = ref(null)
const showCampaignErrors = ref(false)
const hasCampaignErrors = computed(() =>
  Object.keys(form.errors.value).some((field) => field.startsWith('config.campaign'))
)
const updateCampaigns = (campaigns) =>
  form.setFieldValue('config.campaigns', campaigns, hasCampaignErrors.value)
const updateCampaignCooldown = (duration) =>
  form.setFieldValue('config.campaign_cooldown', duration, hasCampaignErrors.value)

// home_apps in form.values only syncs on change events, so pull the live ref for the preview.
const previewConfig = computed(() => {
  const branding = form.values.config?.branding?.[editingTheme.value] || {}
  return {
    ...form.values.config,
    ...branding,
    dark: editingTheme.value === 'dark',
    launcher: { ...form.values.config?.launcher, ...branding.launcher },
    home_apps: homeApps.value,
    help_tree: helpTree.value,
    help_articles: helpArticles.value,
    preview_campaign: activeSection.value === 'campaigns' ? previewCampaign.value : null
  }
})

// InboxView renders the preview in the help rail; feed it this form's live config while mounted.
const livechatPreview = inject('livechatPreview', null)
watch(
  previewConfig,
  (cfg) => {
    if (livechatPreview) livechatPreview.value = cfg
  },
  { immediate: true, deep: true }
)
onBeforeUnmount(() => {
  if (livechatPreview) livechatPreview.value = null
})

// Switching to gradient with no colors set would render a blank picker (black),
// so seed sensible defaults while retaining any colors already chosen.
const onBackgroundTypeChange = (type) => {
  if (type !== 'gradient') return
  const bg = activeBranding.value?.home_screen?.background || {}
  if (!bg.gradient_start) {
    form.setFieldValue(
      `${brandingPath.value}.home_screen.background.gradient_start`,
      DEFAULT_COLOR
    )
  }
  if (!bg.gradient_end) {
    form.setFieldValue(
      `${brandingPath.value}.home_screen.background.gradient_end`,
      DEFAULT_GRADIENT_END
    )
  }
}

const addHomeApp = (type) => {
  if (type === 'announcement') {
    homeApps.value.push({
      type: 'announcement',
      title: '',
      description: '',
      image_url: '',
      url: ''
    })
  } else if (type === 'help') {
    homeApps.value.push({ type: 'help' })
  } else {
    homeApps.value.push({ type: 'external_link', text: '', url: '' })
  }
  updateHomeApps()
}

const HOME_APP_LABELS = {
  announcement: 'globals.terms.announcement',
  external_link: 'admin.inbox.livechat.externalLinks',
  help: 'globals.terms.helpCenter'
}
const homeAppLabel = (type) => t(HOME_APP_LABELS[type], 1)

const hasHelpHomeApp = computed(() => homeApps.value.some((item) => item.type === 'help'))

const removeHomeApp = (index) => {
  homeApps.value.splice(index, 1)
  updateHomeApps()
}

const updateHomeApps = () => {
  showHomeAppsError.value = false
  form.setFieldValue('config.home_apps', homeApps.value)
}

const isHomeAppEmpty = (item) => {
  if (item.type === 'help') return false
  return item.type === 'announcement'
    ? !item.title && !item.description && !item.image_url && !item.url
    : !item.text && !item.url
}

const isHomeAppComplete = (item) => {
  if (item.type === 'help') return true
  return item.type === 'announcement'
    ? Boolean(item.title && item.image_url && item.url)
    : Boolean(item.text && item.url)
}

const incompleteHomeApps = computed(() =>
  homeApps.value.some((item) => !isHomeAppEmpty(item) && !isHomeAppComplete(item))
)

const showHomeAppsError = ref(false)

const textareaToLines = (value) =>
  typeof value === 'string'
    ? value
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
    : []

onMounted(async () => {
  inboxStore.fetchInboxes()
  appSettingsStore.fetchPublicConfig()
  try {
    helpCenters.value = (await api.getHelpCenters()).data.data || []
  } catch {
    helpFailed.value = true
  }
})

// Office hours after the assignment depend on the ones in the chat, and their switch is out of reach once those are off.
const showOfficeHours = (shown, handleChange) => {
  handleChange(shown)
  if (!shown) form.setFieldValue('config.show_office_hours_after_assignment', false)
}

const onSubmit = form.handleSubmit(
  async (values, sent) => {
    showCampaignErrors.value = false
    values.config.trusted_domains = textareaToLines(values.config.trusted_domains)
    values.config.visitors.quick_replies = textareaToLines(values.config.visitors.quick_replies)
    values.config.users.quick_replies = textareaToLines(values.config.users.quick_replies)
    values.config.blocked_ips = textareaToLines(values.config.blocked_ips)

    // Reject partially filled rows to avoid silently discarding typed values.
    if (incompleteHomeApps.value) {
      showHomeAppsError.value = true
      openSection('homeApps')
      emitter.emit(EMITTER_EVENTS.SHOW_TOAST, {
        variant: 'destructive',
        description: t('admin.inbox.livechat.homeApps.incomplete')
      })
      return revealFormError(sent)
    }
    values.config.home_apps = homeApps.value.filter((item) => !isHomeAppEmpty(item))

    if (!values.linked_email_inbox_id) {
      values.linked_email_inbox_id = null
      values.config.continuity = {}
    }

    const pc = JSON.parse(JSON.stringify(prechatConfig.value))
    for (const audience of ['visitors', 'users']) {
      const audienceConfig = pc[audience]
      if (
        audienceConfig.enabled &&
        audienceConfig.fields?.length > 0 &&
        !audienceConfig.fields.some((field) => field.enabled)
      ) {
        audienceConfig.enabled = false
      }
    }
    values.config.prechat_form = pc

    await props.submitForm(values)
  },
  (failed) => {
    const firstKey = Object.keys(failed.errors)[0]
    if (!firstKey) return
    if (firstKey.startsWith('config.branding.')) {
      editingTheme.value = firstKey.split('.')[2] === 'dark' ? 'dark' : 'light'
    }
    if (firstKey.startsWith('config.visitors.')) selectedUserTab.value = 'visitors'
    if (firstKey.startsWith('config.users.')) selectedUserTab.value = 'users'
    const match = FIELD_SECTION.find(
      ([prefix]) => firstKey === prefix || firstKey.startsWith(prefix)
    )
    if (match) openSection(match[1])
    if (firstKey.startsWith('config.campaign')) {
      showCampaignErrors.value = true
      return nextTick(() => campaignsRef.value?.showInvalidField(firstKey))
    }
    return revealFormError(failed)
  }
)

watch(
  () => props.initialValues,
  (newValues) => {
    if (Object.keys(newValues).length === 0) {
      return
    }

    if (Array.isArray(newValues.config?.trusted_domains)) {
      newValues.config.trusted_domains = newValues.config.trusted_domains.join('\n')
    }

    const audienceConfigs = Object.fromEntries(
      ['visitors', 'users'].map((audience) => [
        audience,
        normalizeAudienceConfig(newValues.config, audience)
      ])
    )

    if (Array.isArray(newValues.config?.blocked_ips)) {
      newValues.config.blocked_ips = newValues.config.blocked_ips.join('\n')
    }

    if (newValues.config?.home_apps) {
      // Copy each app: mutating a shared app object retriggers the watcher and resets the form.
      homeApps.value = newValues.config.home_apps.map((app) => ({ ...app }))
    }

    const pc = normalizePrechatConfig(newValues.config?.prechat_form)
    for (const audience of ['visitors', 'users']) {
      const existingFields = pc[audience].fields
      if (existingFields.length === 0) {
        pc[audience].fields = getDefaultPrechatFields()
        continue
      }
      const existingKeys = new Set(existingFields.map((field) => field.key))
      let nextOrder = existingFields.reduce((max, field) => Math.max(max, field.order || 0), 0)
      const missing = getDefaultPrechatFields()
        .filter((field) => !existingKeys.has(field.key))
        .map((field) => ({ ...field, order: ++nextOrder }))
      pc[audience].fields = [...existingFields, ...missing]
    }
    prechatConfig.value = pc

    form.setValues(
      {
        ...newValues,
        config: {
          ...newValues.config,
          ...audienceConfigs,
          prechat_form: pc,
          campaigns: newValues.config?.campaigns || [],
          campaign_cooldown: newValues.config?.campaign_cooldown || '24h',
          help: newValues.config?.help || defaultWidgetHelp(),
          messenger: normalizeMessenger(newValues.config?.messenger),
          features: {
            ...newValues.config?.features,
            transcript: newValues.config?.features?.transcript ?? false
          }
        }
      },
      false
    )
  },
  { deep: true, immediate: true }
)
</script>
