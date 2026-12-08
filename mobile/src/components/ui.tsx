// Small building blocks shared by every screen: buttons, fields, a picker, messages.
import { useState, type ReactNode } from 'react'
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { colors, radius, space } from '../lib/theme'

// ---------- Text ----------

export function Title({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[styles.title, style]}>{children}</Text>
}

export function Muted({ children, style, numberOfLines }: { children: ReactNode; style?: StyleProp<TextStyle>; numberOfLines?: number }) {
  return (
    <Text style={[styles.muted, style]} numberOfLines={numberOfLines}>
      {children}
    </Text>
  )
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return <Text style={styles.sectionLabel}>{children}</Text>
}

// ---------- Layout ----------

// A scrolling screen with the app's padding
export function Screen({ children, refreshControl }: { children: ReactNode; refreshControl?: React.ComponentProps<typeof ScrollView>['refreshControl'] }) {
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={styles.screen}
      keyboardShouldPersistTaps="handled"
      refreshControl={refreshControl}
    >
      {children}
    </ScrollView>
  )
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.row, style]}>{children}</View>
}

// ---------- Buttons ----------

type ButtonKind = 'primary' | 'ghost' | 'danger'

export function Button({
  title,
  onPress,
  kind = 'primary',
  disabled,
  busy,
  small,
  style,
}: {
  title: string
  onPress: () => void
  kind?: ButtonKind
  disabled?: boolean
  busy?: boolean
  small?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const off = disabled || busy
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: off, busy }}
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [
        styles.button,
        small && styles.buttonSmall,
        kind === 'primary' && styles.buttonPrimary,
        kind === 'ghost' && styles.buttonGhost,
        kind === 'danger' && styles.buttonDanger,
        (pressed || off) && { opacity: off ? 0.5 : 0.75 },
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={kind === 'primary' ? colors.onAccent : colors.text} />
      ) : (
        <Text
          style={[
            styles.buttonText,
            small && { fontSize: 13 },
            kind === 'primary' && { color: colors.onAccent },
            kind === 'danger' && { color: '#ff9b9e' },
          ]}
        >
          {title}
        </Text>
      )}
    </Pressable>
  )
}

// A row of choices where one is active (tabs, filters)
export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[]
  value: T
  onChange: (v: T) => void
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.xs }}>
      {options.map((o) => (
        <Pressable
          key={o.value}
          accessibilityRole="tab"
          accessibilityState={{ selected: o.value === value }}
          onPress={() => onChange(o.value)}
          style={[styles.chip, o.value === value && styles.chipActive]}
        >
          <Text style={[styles.chipText, o.value === value && { color: colors.onAccent }]}>{o.label}</Text>
        </Pressable>
      ))}
    </ScrollView>
  )
}

// ---------- Fields ----------

export function Field({ label, hint, ...props }: TextInputProps & { label: string; hint?: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        placeholderTextColor={colors.muted}
        {...props}
        style={[styles.input, props.multiline && { minHeight: 90, textAlignVertical: 'top' }, props.style]}
      />
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  )
}

// A dropdown: shows the chosen option, opens a list to choose from
export function Select<T extends string | number>({
  label,
  value,
  options,
  onChange,
  placeholder = 'Choose…',
  searchable,
}: {
  label: string
  value: T | null | undefined
  options: { value: T; label: string }[]
  onChange: (value: T) => void
  placeholder?: string
  searchable?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const chosen = options.find((o) => o.value === value)
  const q = query.trim().toLowerCase()
  const shown = q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options

  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>{label}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={label} style={styles.input} onPress={() => setOpen(true)}>
        <Text style={{ color: chosen ? colors.text : colors.muted, fontSize: 15 }}>{chosen?.label ?? placeholder}</Text>
      </Pressable>

      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
          <Row style={{ padding: space.lg, justifyContent: 'space-between' }}>
            <Title>{label}</Title>
            <Button title="Close" kind="ghost" small onPress={() => setOpen(false)} />
          </Row>
          {searchable && (
            <TextInput
              autoFocus
              value={query}
              onChangeText={setQuery}
              placeholder="Search"
              placeholderTextColor={colors.muted}
              style={[styles.input, { marginHorizontal: space.lg, marginBottom: space.sm }]}
            />
          )}
          <FlatList
            data={shown}
            keyExtractor={(o) => String(o.value)}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => (
              <Pressable
                style={({ pressed }) => [styles.option, pressed && { backgroundColor: colors.cardRaised }]}
                onPress={() => {
                  onChange(item.value)
                  setOpen(false)
                  setQuery('')
                }}
              >
                <Text style={{ color: colors.text, fontSize: 16, fontWeight: item.value === value ? '700' : '400' }}>{item.label}</Text>
              </Pressable>
            )}
          />
        </SafeAreaView>
      </Modal>
    </View>
  )
}

// ---------- Messages ----------

export function ErrorText({ children }: { children: ReactNode }) {
  if (!children) return null
  return <Text style={[styles.message, styles.error]}>{children}</Text>
}

export function SuccessText({ children }: { children: ReactNode }) {
  if (!children) return null
  return <Text style={[styles.message, styles.success]}>{children}</Text>
}

export function Loading({ text }: { text?: string }) {
  return (
    <View style={{ padding: space.xl, alignItems: 'center', gap: space.sm }}>
      <ActivityIndicator color={colors.text} />
      {text ? <Muted>{text}</Muted> : null}
    </View>
  )
}

export function Pill({ children, color = colors.muted }: { children: ReactNode; color?: string }) {
  return (
    <View style={[styles.pill, { borderColor: color }]}>
      <Text style={{ color, fontSize: 11, fontWeight: '600' }}>{children}</Text>
    </View>
  )
}

export const styles = StyleSheet.create({
  screen: { padding: space.lg, gap: space.md, paddingBottom: 48 },
  title: { color: colors.text, fontSize: 22, fontWeight: '700' },
  muted: { color: colors.muted, fontSize: 14 },
  sectionLabel: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginTop: space.sm,
  },
  card: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: space.lg,
    gap: space.md,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  button: {
    minHeight: 44,
    paddingHorizontal: space.lg,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonSmall: { minHeight: 34, paddingHorizontal: space.md },
  buttonPrimary: { backgroundColor: colors.accent },
  buttonGhost: { borderWidth: 1, borderColor: colors.border },
  buttonDanger: { borderWidth: 1, borderColor: 'rgba(229, 72, 77, 0.5)' },
  buttonText: { color: colors.text, fontSize: 15, fontWeight: '600' },
  chip: {
    paddingHorizontal: space.md,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  chipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { color: colors.text, fontSize: 14 },
  label: { color: colors.muted, fontSize: 13 },
  hint: { color: colors.muted, fontSize: 12 },
  input: {
    minHeight: 44,
    paddingHorizontal: space.md,
    paddingVertical: 10,
    fontSize: 15,
    color: colors.text,
    backgroundColor: colors.input,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    justifyContent: 'center',
  },
  option: { paddingHorizontal: space.lg, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  message: { padding: space.md, borderRadius: radius.md, fontSize: 14, overflow: 'hidden', borderWidth: 1 },
  error: { color: '#ff9b9e', backgroundColor: 'rgba(229, 72, 77, 0.12)', borderColor: 'rgba(229, 72, 77, 0.35)' },
  success: { color: '#8fe0b8', backgroundColor: 'rgba(63, 178, 127, 0.12)', borderColor: 'rgba(63, 178, 127, 0.35)' },
  pill: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2, alignSelf: 'flex-start' },
})
