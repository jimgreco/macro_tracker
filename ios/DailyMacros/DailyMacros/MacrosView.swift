import SwiftUI
import Foundation
import PhotosUI
import UIKit
import UniformTypeIdentifiers

// MARK: - Drag/Drop transferable for entry IDs

struct EntryDragData: Codable, Transferable {
    let entryId: Int
    let mealGroup: String?

    static var transferRepresentation: some TransferRepresentation {
        CodableRepresentation(contentType: .entryDrag)
    }
}

extension UTType {
    static let entryDrag = UTType(exportedAs: "com.dailymacros.entry-drag")
}

struct ManualNutritionDraft: Equatable {
    var name = ""
    var quantity = "1"
    var unit = "serving"
    var calories = ""
    var protein = ""
    var carbs = ""
    var fat = ""
    var fiber = ""

    func item() throws -> [String: Any] {
        let name = name.trimmingCharacters(in: .whitespacesAndNewlines)
        let unit = unit.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty, name.count <= 160 else { throw APIError.serverError("Enter an item name (up to 160 characters).") }
        guard !unit.isEmpty, unit.count <= 32 else { throw APIError.serverError("Enter a unit (up to 32 characters).") }
        func number(_ text: String, _ label: String, min: Double = 0, max: Double = 5000) throws -> Double {
            guard let value = Double(text.trimmingCharacters(in: .whitespacesAndNewlines)),
                  value.isFinite, value >= min, value <= max else {
                throw APIError.serverError("Enter a valid \(label) between \(min.formatted()) and \(max.formatted()).")
            }
            return value
        }
        return [
            "itemName": name, "unit": unit,
            "quantity": try number(quantity, "quantity", min: 0.001, max: 10000),
            "calories": try number(calories, "calorie total", max: 20000),
            "protein": try number(protein, "protein total"),
            "carbs": try number(carbs, "carb total"),
            "fat": try number(fat, "fat total"),
            "fiber": fiber.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? NSNull() : try number(fiber, "fiber total") as Any,
            "source": "manual", "sourceDetail": "Entered nutrition totals", "needsReview": false
        ]
    }
}

struct QuickAddTemplate: Identifiable {
    let id: String
    let savedItemId: Int?
    let name: String
    let quantity: Double
    let unit: String
    let calories: Double
    let protein: Double
    let carbs: Double
    let fat: Double
    var fiber: Double? = nil
    var sourceDetail: String? = nil
    let components: [SavedItemComponent]
    let lastUsedAt: String?
    /// A saved item that has never been logged.
    let neverUsed: Bool
    let searchText: String

    var isSaved: Bool { savedItemId != nil }
    var isMeal: Bool { !components.isEmpty }


    func portion(multiplierText: String) -> QuickAddPortion? {
        let text = multiplierText.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let multiplier = text.isEmpty ? 1 : Double(text),
              multiplier.isFinite, multiplier > 0 else { return nil }
        let portionQuantity = quantity * multiplier
        let scaledComponents = components.map { component in
            SavedItemComponent(
                itemName: component.itemName, quantity: component.quantity * portionQuantity,
                unit: component.unit, calories: component.calories * portionQuantity,
                protein: component.protein * portionQuantity, carbs: component.carbs * portionQuantity,
                fat: component.fat * portionQuantity,
                fiber: component.fiber.map { $0 * portionQuantity }
            )
        }
        let portion = QuickAddPortion(
            quantity: portionQuantity,
            calories: scaledComponents.isEmpty ? calories * multiplier : scaledComponents.reduce(0) { $0 + $1.calories },
            protein: scaledComponents.isEmpty ? protein * multiplier : scaledComponents.reduce(0) { $0 + $1.protein },
            carbs: scaledComponents.isEmpty ? carbs * multiplier : scaledComponents.reduce(0) { $0 + $1.carbs },
            fat: scaledComponents.isEmpty ? fat * multiplier : scaledComponents.reduce(0) { $0 + $1.fat },
            fiber: scaledComponents.isEmpty ? fiber.map { $0 * multiplier } : sumFiber(scaledComponents.map(\.fiber)),
            components: scaledComponents
        )
        let values = [portion.quantity, portion.calories, portion.protein, portion.carbs, portion.fat]
            + scaledComponents.flatMap { [$0.quantity, $0.calories, $0.protein, $0.carbs, $0.fat] }
        guard portion.quantity > 0,
              values.allSatisfy({ $0.isFinite && $0 >= 0 && $0 < Double(Int.max) }) else { return nil }
        return portion
    }

    init(
        id: String,
        savedItemId: Int?,
        name: String,
        quantity: Double,
        unit: String,
        calories: Double,
        protein: Double,
        carbs: Double,
        fat: Double,
        fiber: Double? = nil,
        sourceDetail: String? = nil,
        components: [SavedItemComponent] = [],
        lastUsedAt: String?,
        neverUsed: Bool = false
    ) {
        self.id = id
        self.savedItemId = savedItemId
        self.name = name
        self.quantity = quantity
        self.unit = unit
        self.calories = calories
        self.protein = protein
        self.carbs = carbs
        self.fat = fat
        self.fiber = fiber
        self.sourceDetail = sourceDetail
        self.components = components
        self.lastUsedAt = lastUsedAt
        self.neverUsed = neverUsed
        self.searchText = [
            name,
            unit,
            components.map(\.itemName).joined(separator: " ")
        ].joined(separator: " ").lowercased()
    }
}

/// Reads the server's timestamps. The formatters are shared because creating one
/// costs far more than using it, and lists compare many dates.
enum EntryTimestamp {
    private static let plain = ISO8601DateFormatter()
    private static let fractional: ISO8601DateFormatter = {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter
    }()

    static func date(from iso: String) -> Date {
        fractional.date(from: iso) ?? plain.date(from: iso) ?? .distantPast
    }
}

extension QuickAddTemplate {
    /// "Last used today", "Last used Dec 20", "Last used Dec 20, 2025". Without a date,
    /// a saved item that was never logged reads "Never used" and anything else has no text.
    func lastUsedText(now: Date, calendar: Calendar = .current) -> String? {
        let date = lastUsedAt.map(EntryTimestamp.date(from:)) ?? .distantPast
        guard date != .distantPast else { return neverUsed ? "Never used" : nil }
        let daysAgo = calendar.dateComponents(
            [.day], from: calendar.startOfDay(for: date), to: calendar.startOfDay(for: now)).day ?? 0
        if daysAgo == 0 { return "Last used today" }
        if daysAgo == 1 { return "Last used yesterday" }
        let sameYear = calendar.component(.year, from: date) == calendar.component(.year, from: now)
        return "Last used " + date.formatted(
            sameYear ? .dateTime.month(.abbreviated).day() : .dateTime.month(.abbreviated).day().year())
    }

    /// Saved items in their given order, then the last week's other foods, newest first.
    static func list(savedItems: [SavedItem], entries: [Entry]?, now: Date) -> [QuickAddTemplate] {
        let saved = savedItems.map { item in
            QuickAddTemplate(
                id: "saved-\(item.id)",
                savedItemId: item.id,
                name: item.name,
                quantity: item.quantity,
                unit: item.unit ?? "serving",
                calories: item.calories,
                protein: item.protein,
                carbs: item.carbs,
                fat: item.fat,
                fiber: item.fiber,
                sourceDetail: item.sourceDetail,
                components: item.components ?? [],
                lastUsedAt: item.lastUsedAt,
                neverUsed: item.usageCount == 0
            )
        }
        guard let entries else { return saved }

        // An entry has no components, so it can only repeat a saved item without any.
        let savedSignatures = Set(savedItems.filter { ($0.components ?? []).isEmpty }.map {
            signature(name: $0.name, quantity: $0.quantity, unit: $0.unit, calories: $0.calories,
                      protein: $0.protein, carbs: $0.carbs, fat: $0.fat)
        })
        let cutoff = Calendar.current.date(byAdding: .day, value: -7, to: now) ?? now
        var recent: [String: (loggedAt: Date, template: QuickAddTemplate)] = [:]
        for entry in entries {
            let loggedAt = EntryTimestamp.date(from: entry.consumedAt)
            guard loggedAt >= cutoff else { continue }
            let key = signature(name: entry.itemName, quantity: entry.quantity, unit: entry.unit,
                                calories: entry.calories, protein: entry.protein, carbs: entry.carbs, fat: entry.fat)
            guard !savedSignatures.contains(key) else { continue }
            if let existing = recent[key], existing.loggedAt >= loggedAt { continue }
            recent[key] = (loggedAt, QuickAddTemplate(
                id: "history-\(key.hashValue)",
                savedItemId: nil,
                name: entry.itemName,
                quantity: entry.quantity,
                unit: entry.unit ?? "serving",
                calories: entry.calories,
                protein: entry.protein,
                carbs: entry.carbs,
                fat: entry.fat,
                fiber: entry.fiber,
                lastUsedAt: entry.consumedAt
            ))
        }
        return saved + recent.values.sorted { $0.loggedAt > $1.loggedAt }.map(\.template)
    }

    private static func signature(name: String, quantity: Double, unit: String?, calories: Double,
                                  protein: Double, carbs: Double, fat: Double) -> String {
        [
            name.trimmingCharacters(in: .whitespacesAndNewlines).lowercased(),
            (unit ?? "serving").trimmingCharacters(in: .whitespacesAndNewlines).lowercased(),
            String(format: "%.3f", quantity),
            String(format: "%.3f", calories),
            String(format: "%.3f", protein),
            String(format: "%.3f", carbs),
            String(format: "%.3f", fat)
        ].joined(separator: "|")
    }
}

enum QuickAddMultiplierShortcut: String, CaseIterable, Identifiable {
    case half = "0.5", original = "1", double = "2"
    var id: String { rawValue }

    var label: String {
        switch self {
        case .half: "½×"
        case .original: "1×"
        case .double: "2×"
        }
    }

    var accessibilityLabel: String {
        switch self {
        case .half: "Half portion"
        case .original: "Original portion"
        case .double: "Double portion"
        }
    }

    func isSelected(multiplierText: String) -> Bool {
        Double(multiplierText.trimmingCharacters(in: .whitespacesAndNewlines)) == Double(rawValue)
    }
}

enum QuickAddSourceFilter: String, CaseIterable, Identifiable {
    case all = "All", saved = "Saved", recent = "Recent"
    var id: String { rawValue }

    func display(templates: [QuickAddTemplate], query: String, limit: Int) -> (items: [QuickAddTemplate], hasMore: Bool, isSearching: Bool) {
        let tokens = query.lowercased().split(whereSeparator: { $0.isWhitespace }).map(String.init)
        let matches = templates.filter { template in
            (self == .all || (self == .saved ? template.isSaved : !template.isSaved))
                && tokens.allSatisfy { template.searchText.contains($0) }
        }
        return (Array(matches.prefix(limit)), matches.count > limit, !tokens.isEmpty)
    }
}

struct QuickAddPortion {
    let quantity: Double
    let calories: Double
    let protein: Double
    let carbs: Double
    let fat: Double
    var fiber: Double? = nil
    let components: [SavedItemComponent]
}

private struct QuickMealQueueItem: Identifiable {
    let id: UUID
    let sourceTemplateId: String
    var sourceMealTemplateId: String?
    var sourceMealQuantity: Double?
    var sourceMealUnit: String?
    var name: String
    var quantity: Double
    var unit: String
    var calories: Double
    var protein: Double
    var carbs: Double
    var fat: Double
    var fiber: Double? = nil
}

private struct EditingMealContext: Identifiable, Sendable {
    let mealGroup: String
    let items: [Entry]
    let originalQuantity: Double

    var id: String { mealGroup }
    var first: Entry? { items.first }
}

private struct MealImageAttachment: Identifiable {
    let id = UUID()
    var dataUrl: String
    var previewImage: UIImage?
    var label: String
}

struct MacrosView: View {
    @EnvironmentObject var api: APIClient
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @EnvironmentObject private var auth: AuthManager
    @EnvironmentObject private var appNavigation: AppNavigationModel
    @StateObject private var coachDismissals = CoachDismissalStore.shared
    @State private var dashboard: DashboardResponse?
    @State private var coachSuggestions: [CoachSuggestion] = []
    @State private var savedItems: [SavedItem] = []
    @State private var quickTemplates: [QuickAddTemplate] = []
    @State private var manualDraft = ManualNutritionDraft()
    @State private var showManualEntry = false
    @State private var manualDate = Date()
    @State private var manualScope = ""
    @State private var manualSaveQuickAdd = false
    @State private var manualSaving = false
    @State private var manualAttempted = false
    @State private var manualError: String?
    @State private var manualSuccess: String?
    @State private var mealText = ""
    @State private var consumedAt = Date()
    @State private var selectedPhotoItems: [PhotosPickerItem] = []
    @State private var mealImageAttachments: [MealImageAttachment] = []
    @State private var isLoadingImage = false
    @State private var showCamera = false
    @State private var showBarcodeScanner = false
    @State private var isLookingUpBarcode = false
    @FocusState private var isMealDescriptionFocused: Bool
    @State private var parsedItems: [ParsedMealItem] = []
    @State private var parsedMealName: String?
    @State private var parsedMealQuantity = "1"
    @State private var parsedMealUnit = "serving"
    @State private var parsedMealSource = "ai_text"
    @State private var saveParsedAsQuickAdd = false
    @State private var isParsing = false
    @State private var isSaving = false
    @State private var showParsed = false
    @State private var showAddSheet = false
    @State private var showEditTargets = false
    @State private var isSavingTargets = false
    @State private var showEditParsedItem = false
    @State private var errorMessage: String?
    @State private var isUpdatingDayCompleteness = false
    @State private var selectedDate = AppClock.now
    @State private var selectedDayEntries: [Entry] = []
    @State private var dayEntriesLoad = ScopedHistoryLoad()
    @State private var dayEntriesLoadedScope: String?
    @State private var dayEntriesError: String?
    @State private var showReviewDays = false
    @State private var reviewNavigationRevision = UUID()
    @State private var isMealEditing = false
    @State private var selectedEntryIds: Set<Int> = []
    @State private var selectedMealGroups: Set<String> = []
    @State private var isApplyingMealSelectionAction = false
    @State private var showCombineMealNamePrompt = false
    @State private var combineMealName = ""
    @State private var pendingCombineEntryIds: [Int] = []

    // Entry editing state
    @State private var editingEntry: Entry?
    @State private var editItemName = ""
    @State private var editQuantity = ""
    @State private var editUnit = ""
    @State private var editEntryCal = ""
    @State private var editEntryProtein = ""
    @State private var editEntryCarbs = ""
    @State private var editEntryFat = ""
    @State private var editEntryFiber = ""
    @State private var editEntryDate = Date()
    @State private var copyTargetDate = AppClock.now
    @State private var editSaveError: String?
    @State private var saveEditedEntryAsQuickAdd = false
    // Store originals for scaling
    @State private var origQuantity: Double = 0
    @State private var origCal: Double = 0
    @State private var origProtein: Double = 0
    @State private var origCarbs: Double = 0
    @State private var origFat: Double = 0
    @State private var origFiber: Double? = nil

    // Meal editing state
    @State private var editingMeal: EditingMealContext?
    @State private var editMealName = ""
    @State private var editMealDate = Date()
    @State private var editMealQuantity = ""
    @State private var editMealUnit = ""
    @State private var saveEditedMealAsQuickAdd = false

    // Parsed item editing state
    @State private var editingParsedIndex: Int?
    @State private var editParsedName = ""
    @State private var editParsedQuantity = ""
    @State private var editParsedUnit = ""
    @State private var editParsedCal = ""
    @State private var editParsedProtein = ""
    @State private var editParsedCarbs = ""
    @State private var editParsedFat = ""
    @State private var editParsedFiber = ""
    @State private var origParsedQuantity: Double = 0
    @State private var origParsedCal: Double = 0
    @State private var origParsedProtein: Double = 0
    @State private var origParsedCarbs: Double = 0
    @State private var origParsedFat: Double = 0
    @State private var origParsedFiber: Double? = nil

    // Quick add editing state
    @State private var quickMultiplier = "1"
    @State private var quickSearchText = ""
    @State private var quickSourceFilter: QuickAddSourceFilter = .all
    @State private var quickMealName = ""
    @State private var showQuickMealNamePrompt = false
    @State private var isLoadingSavedItems = false
    @State private var savedItemsLoadID = UUID()
    @State private var hasLoadedSavedItems = false
    @State private var quickMealQueue: [QuickMealQueueItem] = []
    @State private var recentlyQueuedQuickTemplateId: String?
    @State private var quickQueuedFeedbackToken = UUID()
    @State private var editingQuickTemplate: QuickAddTemplate?
    @State private var editingQuickMealQueueItem: QuickMealQueueItem?
    @State private var editQuickName = ""
    @State private var editQuickQuantity = ""
    @State private var editQuickUnit = ""
    @State private var editQuickCal = ""
    @State private var editQuickProtein = ""
    @State private var editQuickCarbs = ""
    @State private var editQuickFat = ""
    @State private var editQuickFiber = ""
    @State private var editQueuedQuickName = ""
    @State private var editQueuedQuickQuantity = ""
    @State private var editQueuedQuickUnit = ""
    @State private var editQueuedQuickCal = ""
    @State private var editQueuedQuickProtein = ""
    @State private var editQueuedQuickCarbs = ""
    @State private var editQueuedQuickFat = ""
    @State private var editQueuedQuickFiber = ""
    @State private var origQueuedQuickQuantity: Double = 0
    @State private var origQueuedQuickCal: Double = 0
    @State private var origQueuedQuickProtein: Double = 0
    @State private var origQueuedQuickCarbs: Double = 0
    @State private var origQueuedQuickFat: Double = 0
    @State private var origQueuedQuickFiber: Double? = nil

    // Drag state
    @State private var isDragging = false

    // Trend chart state
    @State private var dashboardLoad = ScopedHistoryLoad()
    @State private var trendLoad = ScopedHistoryLoad()
    @State private var trendPeriod = "week"
    @State private var trendData: [DailyTotals] = []
    @State private var trendTargets: MacroTargets?
    @State private var trendLoadedScope: String?
    @State private var trendLoadError = false
    @State private var selectedTrendMacro = "calories"
    @State private var trendChartSelection: Int?

    // Target editing state
    @State private var editCalories = ""
    @State private var editProtein = ""
    @State private var editCarbs = ""
    @State private var editFat = ""
    @State private var editFiber = ""

    private let trendPeriods = ["week", "month", "year"]
    private let macroOptions = ["calories", "protein", "carbs", "fat", "fiber"]
    private let addSheetTopAnchor = "add-sheet-top"
    private let quickItemsVisibleLimit = 40
    private let maxMealImageAttachments = 4

    private var hasMealImage: Bool {
        !mealImageAttachments.isEmpty
    }

    private var mealDescriptionPlaceholder: String {
        hasMealImage ? "Optional: add a description, or parse from photo only." : "Describe your meal..."
    }

    private func rebuildQuickTemplates() {
        quickTemplates = QuickAddTemplate.list(savedItems: savedItems, entries: dashboard?.entries, now: AppClock.now)
    }

    private func quickTemplateDisplay() -> (items: [QuickAddTemplate], hasMore: Bool, isSearching: Bool) {
        quickSourceFilter.display(templates: quickTemplates, query: quickSearchText, limit: quickItemsVisibleLimit)
    }

    private var accountTimeZone: TimeZone {
        TimeZone(identifier: auth.user?.timezone ?? "") ?? .current
    }

    private var accountCalendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = accountTimeZone
        return calendar
    }

    private var dateString: String {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        f.timeZone = accountTimeZone
        return f.string(from: selectedDate)
    }

    private var accountScope: String {
        "\(auth.user?.id ?? "")|\(accountTimeZone.identifier)"
    }

    private var dashboardScope: String { "\(accountScope)|\(dateString)" }
    private var trendScope: String { "\(accountScope)|\(trendPeriod)" }

    private var isoTimestamp: String {
        let f = ISO8601DateFormatter()
        f.timeZone = accountTimeZone
        return f.string(from: consumedAt)
    }

    private var quickMealQueueTotals: (calories: Double, protein: Double, carbs: Double, fat: Double) {
        quickMealQueue.reduce((calories: 0.0, protein: 0.0, carbs: 0.0, fat: 0.0)) { totals, item in
            (
                calories: totals.calories + item.calories,
                protein: totals.protein + item.protein,
                carbs: totals.carbs + item.carbs,
                fat: totals.fat + item.fat
            )
        }
    }

    var body: some View {
        macroScreen
    }

    private var macroScreen: some View {
        NavigationStack {
            ZStack(alignment: .bottom) {
                ScrollViewReader { scroll in
                ScrollView {
                    VStack(spacing: 20) {
                        if dashboard != nil {
                            AICoachSlot(
                                dismissals: coachDismissals,
                                suggestions: coachSuggestions,
                                isActive: appNavigation.selectedDestination == .macros,
                                onPrimaryAction: { _, action in
                                    handleCoachAction(action)
                                }
                            )
                        }

                        datePicker.id("nutrition-day-log")

                        if let dash = dashboard, dash.currentDayTotals.day == dateString {
                            macroSummaryCard(dash)
                        }
                        selectedDayEntriesSection

                        trendSection

                        // Extra space for trash zone
                        if isDragging {
                            Spacer().frame(height: 100)
                        }
                    }
                    .padding()
                    .frame(maxWidth: .infinity, alignment: .top)
                }
                .appScreenBackground(accent: AppVisualSystem.ColorToken.protein)
                .onChange(of: reviewNavigationRevision) { _, _ in
                    scroll.scrollTo("nutrition-day-log", anchor: .top)
                }
                }

                // Trash drop zone
                if isDragging {
                    trashDropZone
                }
            }
            .navigationTitle("Macros")
            .toolbar {
                addMealToolbar
                ToolbarItem(placement: .primaryAction) {
                    AccountToolbarButton()
                }
            }
            .sheet(isPresented: $showAddSheet, onDismiss: {
                quickMealQueue = []
                quickMealName = ""
                recentlyQueuedQuickTemplateId = nil
                showQuickMealNamePrompt = false
                editingQuickMealQueueItem = nil
            }) {
                addSheet
            }
            .sheet(isPresented: $showEditTargets) {
                editTargetsSheet
            }
            .sheet(item: $editingEntry) { entry in
                editEntrySheet(entry: entry)
            }
            .sheet(item: $editingMeal) { meal in
                editMealSheet(meal: meal)
            }
            .sheet(isPresented: $showReviewDays) {
                NutritionDayReviewSheet(
                    review: NutritionDayReview(rows: trendData, scope: trendPeriod,
                                               today: AppClock.now, timeZone: accountTimeZone),
                    timeZone: accountTimeZone
                ) { day in
                    guard trendLoadedScope == trendScope else { return }
                    showReviewDays = false
                    selectNutritionDay(day.date)
                    reviewNavigationRevision = UUID()
                }
            }
            .task {
                Task { await loadSavedItems(showErrors: false) }
                await loadDashboard()
                await loadTrend()
            }
            .onAppear {
                handlePendingQuickAction()
            }
            .onChange(of: appNavigation.pendingQuickAction) { _, _ in
                handlePendingQuickAction()
            }
            .onChange(of: appNavigation.coachActionRevision) { _, _ in
                handlePendingQuickAction()
            }
            .onChange(of: accountScope) { _, _ in
                showManualEntry = false
                manualDraft = ManualNutritionDraft()
                manualSuccess = nil
                showReviewDays = false
                dashboardLoad = ScopedHistoryLoad()
                dayEntriesLoad = ScopedHistoryLoad()
                trendLoad = ScopedHistoryLoad()
                dashboard = nil
                selectedDayEntries = []
                dayEntriesLoadedScope = nil
                dayEntriesError = nil
                trendData = []
                trendTargets = nil
                trendLoadedScope = nil
                trendLoadError = false
                savedItems = []
                quickTemplates = []
                savedItemsLoadID = UUID()
                isLoadingSavedItems = false
                hasLoadedSavedItems = false
                isUpdatingDayCompleteness = false
                clearMealSelection()
                selectedDate = AppClock.now
                Task {
                    await loadSavedItems(showErrors: false)
                    await loadDashboard()
                    await loadTrend()
                }
            }
            .refreshable {
                await loadDashboard()
                await loadTrend()
            }
            .alert("Error", isPresented: Binding(get: { errorMessage != nil }, set: { if !$0 { errorMessage = nil } })) {
                Button("OK") { errorMessage = nil }
            } message: {
                Text(errorMessage ?? "")
            }
            .alert("Name Meal", isPresented: $showCombineMealNamePrompt) {
                TextField("Meal name", text: $combineMealName)
                    .textInputAutocapitalization(.words)
                    .disableAutocorrection(false)

                Button("Cancel", role: .cancel) {
                    clearPendingCombineMeal()
                }
                Button("Save") {
                    Task { await combinePendingSelectedEntries() }
                }
                .disabled(combineMealName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || isApplyingMealSelectionAction)
            } message: {
                Text("Give this meal a name before combining the selected items.")
            }
        }
    }

    @ToolbarContentBuilder
    private var addMealToolbar: some ToolbarContent {
        ToolbarItemGroup(placement: .primaryAction) {
            Button {
                beginLogMeal()
            } label: {
                Image(systemName: "plus")
                    .font(.headline)
                    .foregroundStyle(Color.neonCyan)
                    .frame(width: 44, height: 44)
                    .contentShape(Rectangle())
            }
            .accessibilityLabel("Log meal")
        }
    }

    private func beginLogMeal() {
        showParsed = false
        mealText = ""
        consumedAt = Date()
        quickSearchText = ""
        quickSourceFilter = .all
        quickMealName = ""
        quickMealQueue = []
        recentlyQueuedQuickTemplateId = nil
        clearMealImage()
        showAddSheet = true
        if !hasLoadedSavedItems {
            Task { await loadSavedItems() }
        }
    }

    private func handlePendingQuickAction() {
        if let action = appNavigation.consumeCoachAction(
            for: .macros,
            matching: [
                .openLogMeal,
                .openQuickAdd,
                .logMealItem,
                .editTargets
            ]
        ) {
            handleCoachAction(action)
            return
        }
        guard appNavigation.consume(.logMeal) else { return }
        beginLogMeal()
    }

    // MARK: - Trash Drop Zone

    private var trashDropZone: some View {
        VStack(spacing: 4) {
            Image(systemName: "trash.fill")
                .font(.title2)
            Text("Drop to delete")
                .font(.caption2)
        }
        .foregroundStyle(Color.neonPink)
        .frame(maxWidth: .infinity)
        .frame(height: 80)
        .background(Color.neonPink.opacity(0.15))
        .overlay(
            RoundedRectangle(cornerRadius: 16)
                .stroke(Color.neonPink.opacity(0.4), style: StrokeStyle(lineWidth: 2, dash: [8, 4]))
        )
        .cornerRadius(16)
        .padding(.horizontal)
        .padding(.bottom, 8)
        .dropDestination(for: EntryDragData.self) { items, _ in
            guard let item = items.first else { return false }
            Task { await deleteEntry(item.entryId) }
            return true
        } isTargeted: { _ in }
        .transition(.move(edge: .bottom).combined(with: .opacity))
        .animation(.easeOut(duration: 0.2), value: isDragging)
    }

    // MARK: - Date Picker

    private func selectNutritionDay(_ date: Date) {
        selectedDate = date
        clearMealSelection()
        Task { await loadDashboard() }
    }

    private var datePicker: some View {
        return HStack {
            Button {
                selectNutritionDay(accountCalendar.date(byAdding: .day, value: -1, to: selectedDate)!)
            } label: {
                Image(systemName: "chevron.left")
                    .foregroundStyle(Color.neonCyan)
            }
            .accessibilityLabel("Previous day")
            Spacer()
            VStack(spacing: 0) {
                Text(selectedDate, style: .date)
                    .font(.headline)
                    .environment(\.timeZone, accountTimeZone)
                    .accessibilityIdentifier("nutrition-selected-day")
                if !accountCalendar.isDate(selectedDate, inSameDayAs: AppClock.now) {
                    Button("Back to today") {
                        selectNutritionDay(AppClock.now)
                    }
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(Color.neonCyan)
                    .buttonStyle(.plain)
                    .frame(minHeight: 32)
                }
            }
            .padding(.vertical, 6)
            Spacer()
            Button {
                selectNutritionDay(accountCalendar.date(byAdding: .day, value: 1, to: selectedDate)!)
            } label: {
                Image(systemName: "chevron.right")
                    .foregroundStyle(Color.neonCyan)
            }
            .accessibilityLabel("Next day")
        }
        .padding(.horizontal, 14)
        .frame(minHeight: 48)
        .background(
            AppVisualSystem.ColorToken.surface,
            in: Capsule()
        )
        .overlay {
            Capsule()
                .stroke(AppVisualSystem.ColorToken.border, lineWidth: 1)
        }
    }

    // MARK: - Macro Summary

    private func macroSummaryCard(_ dash: DashboardResponse) -> some View {
        let totals = dash.currentDayTotals
        let targets = dash.targets

        return VStack(spacing: 12) {
            AppSectionHeader(
                title: "Daily totals",
                subtitle: "Progress against your targets",
                systemImage: "chart.bar.fill",
                tint: AppVisualSystem.ColorToken.accent
            ) {
                Button("edit targets") {
                    populateMacroTargetFields(from: targets)
                    showEditTargets = true
                }
                .font(.caption)
                .foregroundStyle(Color.neonCyan)
            }

            macroRow("Calories", value: totals.calories, target: targets.calories, unit: "kcal", color: .neonYellow)
            macroRow("Protein", value: totals.protein, target: targets.protein, unit: "g", color: .neonGreen)
            macroRow("Carbs", value: totals.carbs, target: targets.carbs, unit: "g", color: .neonCyan)
            macroRow("Fat", value: totals.fat, target: targets.fat, unit: "g", color: .neonPink)
            if let fiber = totals.fiber {
                macroRow("Fiber", value: fiber, target: targets.fiber ?? 0, unit: "g", color: .neonCyan)
            } else {
                Text("Fiber unknown or incomplete · Goal: \(Int(targets.fiber ?? 0)) g")
                    .font(.caption).foregroundStyle(Color.mutedText)
            }

            dayCompletenessControl(totals)
        }
        .appSurface(
            .tinted(AppVisualSystem.ColorToken.accent),
            cornerRadius: AppVisualSystem.Radius.hero
        )
    }

    private func dayCompletenessControl(_ totals: DailyTotals) -> some View {
        let state = totals.completeness?.state ?? .unknown
        let isComplete = state == .complete
        let title = isComplete
            ? "Day marked complete"
            : state == .partial ? "Day reopened" : "Completeness not set"
        let detail: String = {
            if isComplete {
                return "Included in nutrition coaching and analysis. You can still edit entries."
            }
            if state == .partial {
                return "Excluded from nutrition comparisons until you mark it complete again."
            }
            return totals.completeness?.suggestionReason
                ?? "Mark complete only when this day’s nutrition log is finished."
        }()

        return VStack(spacing: 10) {
            Divider()
                .overlay(Color.white.opacity(0.08))

            HStack(alignment: .top, spacing: 12) {
                Image(systemName: isComplete ? "checkmark.circle.fill" : "circle.dashed")
                    .foregroundStyle(isComplete ? Color.neonGreen : Color.mutedText)
                    .accessibilityHidden(true)

                VStack(alignment: .leading, spacing: 3) {
                    Text(title)
                        .font(.caption.bold())
                    Text(detail)
                        .font(.caption2)
                        .foregroundStyle(Color.mutedText)
                        .fixedSize(horizontal: false, vertical: true)
                }

                Spacer(minLength: 8)

                Button(isComplete ? "Reopen day" : "Mark complete") {
                    Task {
                        await updateDayCompleteness(isComplete ? .partial : .complete)
                    }
                }
                .font(.caption.bold())
                .foregroundStyle(isComplete ? Color.mutedText : Color.neonGreen)
                .disabled(isUpdatingDayCompleteness)
                .accessibilityLabel(isComplete ? "Reopen nutrition day" : "Mark nutrition day complete")
            }
        }
    }

    @MainActor
    private func applyDayCompleteness(_ completeness: DayCompleteness) async {
        func updatedTotals(_ totals: DailyTotals) -> DailyTotals {
            guard totals.day == completeness.day else { return totals }
            return DailyTotals(
                day: totals.day,
                calories: totals.calories,
                protein: totals.protein,
                carbs: totals.carbs,
                fat: totals.fat,
                fiber: totals.fiber,
                completeness: completeness
            )
        }

        if let current = dashboard {
            dashboard = DashboardResponse(
                currentDayTotals: updatedTotals(current.currentDayTotals),
                previousDays: current.previousDays.map(updatedTotals),
                sevenDayAverage: current.sevenDayAverage,
                entries: current.entries,
                targets: current.targets,
                pagination: current.pagination
            )
        }
        trendData = trendData.map(updatedTotals)
        // A newly completed empty day may not have appeared in the last totals response.
        if !trendData.contains(where: { $0.day == completeness.day }),
           let current = dashboard?.currentDayTotals, current.day == completeness.day {
            trendData.append(current)
        }
        await rebuildCoachSuggestions()
    }

    private func updateDayCompleteness(_ state: NutritionDayState) async {
        guard !isUpdatingDayCompleteness else { return }
        let ownerScope = accountScope
        isUpdatingDayCompleteness = true
        defer { if ownerScope == accountScope { isUpdatingDayCompleteness = false } }

        do {
            let response = try await api.setNutritionDayCompleteness(
                day: dateString,
                state: state,
                timezone: accountTimeZone.identifier
            )
            guard ownerScope == accountScope, !Task.isCancelled else { return }
            errorMessage = nil
            await applyDayCompleteness(response.completeness)
        } catch {
            guard ownerScope == accountScope, !Task.isCancelled else { return }
            errorMessage = error.localizedDescription
        }
    }

    private func macroRow(_ label: String, value: Double, target: Double, unit: String, color: Color) -> some View {
        let progress = target > 0 ? value / target : 0

        return VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text(label)
                    .font(.subheadline.bold())
                Spacer()
                Text(target > 0
                    ? "\(Int(value)) / \(Int(target)) \(unit)"
                    : "\(Int(value)) \(unit) · No target")
                    .font(.subheadline)
                    .foregroundStyle(Color.mutedText)
            }
            macroProgressBar(progress: progress, color: color)
        }
    }

    private func macroProgressBar(progress: Double, color: Color) -> some View {
        GeometryReader { geo in
            let clippedProgress = CGFloat(min(max(progress, 0), 1))
            let trackWidth = geo.size.width
            let fillWidth = clippedProgress == 0 ? 0 : min(trackWidth, max(10, trackWidth * clippedProgress))

            ZStack(alignment: .leading) {
                Capsule()
                    .fill(Color.white.opacity(0.08))
                    .overlay {
                        Capsule()
                            .stroke(AppVisualSystem.ColorToken.border, lineWidth: 1)
                    }

                Capsule()
                    .fill(
                        LinearGradient(
                            colors: [
                                color.opacity(0.78),
                                color
                            ],
                            startPoint: .leading,
                            endPoint: .trailing
                        )
                    )
                    .frame(width: fillWidth)
                    .shadow(color: color.opacity(0.16), radius: 3)
            }
        }
        .frame(height: 10)
        .animation(.easeOut(duration: 0.25), value: progress)
    }

    // MARK: - Entries List

    private var selectedDayEntriesSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            if dayEntriesLoadedScope == dashboardScope {
                entriesList(selectedDayEntries)
            }
            if let dayEntriesError, dayEntriesLoad.currentRequest?.scope == dashboardScope {
                Text(dayEntriesError)
                    .font(.callout)
                    .foregroundStyle(Color.mutedText)
                    .accessibilityIdentifier("nutrition-day-entries-error")
                Button("Retry loading entries") {
                    Task { await loadDayEntries() }
                }
                .disabled(dayEntriesLoad.isLoading)
            } else if dayEntriesLoad.isLoading {
                ProgressView("Loading entries…")
                    .frame(maxWidth: .infinity)
                    .accessibilityIdentifier("nutrition-day-entries-loading")
            }
        }
    }

    private func entriesList(_ entries: [Entry]) -> some View {
        let grouped = Dictionary(grouping: entries, by: { $0.mealGroup ?? "single_\($0.id)" })
        let keys = entries.map { $0.mealGroup ?? "single_\($0.id)" }
        let orderedKeys = keys.reduce(into: [String]()) { if !$0.contains($1) { $0.append($1) } }

        return VStack(alignment: .leading, spacing: 10) {
            AppSectionHeader(
                title: "Logged entries",
                subtitle: entries.isEmpty ? "Nothing logged for this day" : "\(entries.count) item\(entries.count == 1 ? "" : "s")",
                systemImage: "list.bullet",
                tint: AppVisualSystem.ColorToken.accent
            ) {
                if !entries.isEmpty {
                    Button(isMealEditing ? "done" : "edit meals") {
                        toggleMealEditing()
                    }
                    .font(.caption.bold())
                    .foregroundStyle(Color.neonCyan)
                }
            }

            if isMealEditing && hasMealSelection {
                mealSelectionActionBar(entries: entries)
            }

            ForEach(orderedKeys, id: \.self) { key in
                if let items = grouped[key] {
                    if items.count > 1 {
                        mealGroupCard(items: items, allEntries: entries)
                    } else {
                        singleEntryCard(items[0], allEntries: entries)
                    }
                }
            }

            if entries.isEmpty {
                Text("No entries for this day")
                    .foregroundStyle(Color.mutedText)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 32)
            }
        }
    }

    private var hasMealSelection: Bool {
        !selectedEntryIds.isEmpty || !selectedMealGroups.isEmpty
    }

    private func selectedEntries(in entries: [Entry]) -> [Entry] {
        entries.filter { selectedEntryIds.contains($0.id) }
    }

    private func selectedMealEntries(in entries: [Entry]) -> [Entry] {
        entries.filter { entry in
            guard let mealGroup = entry.mealGroup else { return false }
            return selectedMealGroups.contains(mealGroup)
        }
    }

    private func selectedMealSelectionCount(in entries: [Entry]) -> Int {
        let visibleEntryCount = entries.filter { selectedEntryIds.contains($0.id) }.count
        let visibleMealCount = Set(entries.compactMap { entry -> String? in
            guard let mealGroup = entry.mealGroup, selectedMealGroups.contains(mealGroup) else {
                return nil
            }
            return mealGroup
        }).count
        return visibleEntryCount + visibleMealCount
    }

    private func canCombineSelectedEntries(in entries: [Entry]) -> Bool {
        let selected = selectedEntries(in: entries)
        return selectedMealGroups.isEmpty
            && selected.count >= 2
            && selected.allSatisfy { $0.mealGroup == nil }
    }

    private func canRemoveSelectedEntriesFromMeal(in entries: [Entry]) -> Bool {
        let selected = selectedEntries(in: entries)
        let groups = Set(selected.compactMap(\.mealGroup))
        return selectedMealGroups.isEmpty
            && !selected.isEmpty
            && groups.count == 1
            && selected.count == selectedEntryIds.count
    }

    private func toggleMealEditing() {
        isMealEditing.toggle()
        if !isMealEditing {
            clearMealSelection()
        }
    }

    private func clearMealSelection() {
        selectedEntryIds.removeAll()
        selectedMealGroups.removeAll()
        clearPendingCombineMeal()
    }

    private func toggleEntrySelection(_ entry: Entry, allEntries: [Entry]) {
        guard isMealEditing else { return }

        if selectedEntryIds.contains(entry.id) {
            selectedEntryIds.remove(entry.id)
            return
        }

        let currentEntries = selectedEntries(in: allEntries)
        selectedMealGroups.removeAll()

        if let mealGroup = entry.mealGroup {
            let currentGroups = Set(currentEntries.compactMap(\.mealGroup))
            let hasUngroupedSelection = currentEntries.contains { $0.mealGroup == nil }
            if hasUngroupedSelection || currentGroups.contains(where: { $0 != mealGroup }) {
                selectedEntryIds.removeAll()
            }
        } else if currentEntries.contains(where: { $0.mealGroup != nil }) {
            selectedEntryIds.removeAll()
        }

        selectedEntryIds.insert(entry.id)
    }

    private func toggleMealGroupSelection(_ mealGroup: String) {
        guard isMealEditing else { return }
        selectedEntryIds.removeAll()

        if selectedMealGroups.contains(mealGroup) {
            selectedMealGroups.remove(mealGroup)
        } else {
            selectedMealGroups.insert(mealGroup)
        }
    }

    private func selectionIcon(isSelected: Bool) -> some View {
        Image(systemName: isSelected ? "checkmark.circle.fill" : "circle")
            .font(.title3)
            .foregroundStyle(isSelected ? Color.neonCyan : Color.mutedText.opacity(0.8))
            .frame(width: 26)
    }

    private func selectedRowBackground(isSelected: Bool) -> some View {
        RoundedRectangle(cornerRadius: 10)
            .fill(isSelected ? Color.neonCyan.opacity(0.16) : Color.panelBg)
    }

    private func selectedRowStroke(isSelected: Bool, color: Color = .neonCyan) -> some View {
        RoundedRectangle(cornerRadius: 10)
            .stroke(isSelected ? color.opacity(0.9) : Color.clear, lineWidth: 1.5)
    }

    private func mealSelectionActionBar(entries: [Entry]) -> some View {
        HStack(spacing: 8) {
            Text("\(selectedMealSelectionCount(in: entries)) selected")
                .font(.caption.bold())
                .foregroundStyle(Color.mutedText)
                .lineLimit(1)

            Spacer(minLength: 4)

            if canCombineSelectedEntries(in: entries) {
                Button {
                    Task { await combineSelectedEntries(in: entries) }
                } label: {
                    Label("Combine", systemImage: "rectangle.stack.badge.plus")
                }
                .tint(Color.neonGreen)
            }

            if canRemoveSelectedEntriesFromMeal(in: entries) {
                Button {
                    Task { await removeSelectedEntriesFromMeal(in: entries) }
                } label: {
                    Label("Remove", systemImage: "arrow.up.right.square")
                }
                .tint(Color.neonCyan)
            }

            Button(role: .destructive) {
                Task { await deleteSelectedMeals(in: entries) }
            } label: {
                Label("Delete", systemImage: "trash")
            }
            .tint(Color.neonPink)
        }
        .font(.caption.bold())
        .labelStyle(.titleAndIcon)
        .buttonStyle(.bordered)
        .disabled(isApplyingMealSelectionAction)
        .padding(10)
        .background(Color.white.opacity(0.06))
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .overlay(
            RoundedRectangle(cornerRadius: 12)
                .stroke(Color.white.opacity(0.08), lineWidth: 1)
        )
    }

    // MARK: - Single Entry Card

    @ViewBuilder
    private func singleEntryCard(_ entry: Entry, allEntries: [Entry]) -> some View {
        let isSelected = selectedEntryIds.contains(entry.id)
        let content = HStack(spacing: 8) {
            if isMealEditing {
                selectionIcon(isSelected: isSelected)
            }
            entryRowContent(entry)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .background(selectedRowBackground(isSelected: isSelected))
        .overlay(selectedRowStroke(isSelected: isSelected))
        .contentShape(Rectangle())
        .onTapGesture {
            if isMealEditing {
                toggleEntrySelection(entry, allEntries: allEntries)
            } else {
                beginEditEntry(entry)
            }
        }
        .dropDestination(for: EntryDragData.self) { items, _ in
            guard let dropped = items.first, dropped.entryId != entry.id else { return false }
            Task { await combineEntries(ids: [entry.id, dropped.entryId]) }
            return true
        } isTargeted: { _ in
            // Visual feedback handled by overlay
        }
        .accessibilityAddTraits(isSelected ? [.isSelected] : [])

        if isMealEditing {
            content
        } else {
            SwipeToDeleteRow(actionTint: Color.neonPink) {
                Task { await deleteEntry(entry.id) }
            } content: {
                content
            }
        }
    }

    // MARK: - Meal Group Card

    private func mealGroupCard(items: [Entry], allEntries: [Entry]) -> some View {
        let totalCal = items.reduce(0) { $0 + $1.calories }
        let totalP = items.reduce(0) { $0 + $1.protein }
        let totalC = items.reduce(0) { $0 + $1.carbs }
        let totalF = items.reduce(0) { $0 + $1.fat }
        let mealGroup = items.first?.mealGroup
        let isSelected = mealGroup.map { selectedMealGroups.contains($0) } ?? false

        return VStack(alignment: .leading, spacing: 0) {
            // Meal header — tappable to edit meal
            HStack(spacing: 8) {
                if isMealEditing {
                    selectionIcon(isSelected: isSelected)
                }
                VStack(alignment: .leading, spacing: 2) {
                    Text(items.first?.mealName ?? "Meal")
                        .font(.subheadline.bold())
                        .foregroundStyle(Color.neonGreen)
                    Text("\(compactNumberText(items.first?.mealQuantity ?? 1)) \(items.first?.mealUnit ?? "serving")")
                        .font(.caption2)
                        .foregroundStyle(Color.mutedText)
                }
                Spacer()
                VStack(alignment: .trailing, spacing: 2) {
                    Text("\(Int(totalCal)) kcal")
                        .font(.subheadline.bold())
                        .foregroundStyle(Color.neonGreen)
                    Text(macroBreakdownText(protein: totalP, carbs: totalC, fat: totalF))
                        .font(.caption2)
                        .foregroundStyle(Color.mutedText)
                        .lineLimit(1)
                        .minimumScaleFactor(0.75)
                    Text(fiberLabel(sumFiber(items.map(\.fiber))))
                        .font(.caption2)
                        .foregroundStyle(Color.mutedText)
                }
                if !isMealEditing {
                    Image(systemName: "chevron.right")
                        .font(.caption)
                        .foregroundStyle(Color.mutedText)
                }
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 10)
            .contentShape(Rectangle())
            .background(isSelected ? Color.neonCyan.opacity(0.12) : Color.clear)
            .onTapGesture {
                if isMealEditing, let mealGroup {
                    toggleMealGroupSelection(mealGroup)
                } else {
                    beginEditMeal(items: items)
                }
            }
            // Drop onto meal header to add to this meal
            .dropDestination(for: EntryDragData.self) { droppedItems, _ in
                guard let dropped = droppedItems.first else { return false }
                // Don't drop onto own meal
                if dropped.mealGroup == items.first?.mealGroup { return false }
                Task { await addToMealGroup(entryId: dropped.entryId, existingItems: items) }
                return true
            } isTargeted: { _ in }

            // Divider
            Rectangle()
                .fill(Color.white.opacity(0.08))
                .frame(height: 1)
                .padding(.horizontal, 8)

            // Sub-items
            VStack(alignment: .leading, spacing: 0) {
                ForEach(items) { entry in
                    subItemRow(entry: entry, allEntries: allEntries)

                    if entry.id != items.last?.id {
                        Rectangle()
                            .fill(Color.white.opacity(0.04))
                            .frame(height: 1)
                            .padding(.leading, 24)
                            .padding(.trailing, 12)
                    }
                }
            }
        }
        .background(AppVisualSystem.ColorToken.surface)
        .overlay(
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .stroke(isSelected ? Color.neonCyan.opacity(0.9) : Color.neonGreen.opacity(0.2), lineWidth: isSelected ? 1.5 : 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
        .accessibilityAddTraits(isSelected ? [.isSelected] : [])
    }

    @ViewBuilder
    private func subItemRow(entry: Entry, allEntries: [Entry]) -> some View {
        let isSelected = selectedEntryIds.contains(entry.id)
        let content = HStack(spacing: 8) {
            if isMealEditing {
                selectionIcon(isSelected: isSelected)
            }
            entryRowContent(entry, isSubItem: true)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 6)
        .background(isSelected ? Color.neonCyan.opacity(0.14) : Color.clear)
        .contentShape(Rectangle())
        .onTapGesture {
            if isMealEditing {
                toggleEntrySelection(entry, allEntries: allEntries)
            } else {
                beginEditEntry(entry)
            }
        }
        .accessibilityAddTraits(isSelected ? [.isSelected] : [])

        if isMealEditing {
            content
        } else {
            SwipeToDeleteRow(actionTint: Color.neonPink) {
                Task { await deleteEntry(entry.id) }
            } content: {
                content
                    .contextMenu {
                        Button { beginEditEntry(entry) } label: {
                            Label("Edit Item", systemImage: "pencil")
                        }
                        Button {
                            Task { await removeFromGroup(entryId: entry.id) }
                        } label: {
                            Label("Remove from Meal", systemImage: "arrow.up.right.square")
                        }
                        Button(role: .destructive) {
                            Task { await deleteEntry(entry.id) }
                        } label: {
                            Label("Delete", systemImage: "trash")
                        }
                    }
            }
        }
    }

    private func entryRowContent(_ entry: Entry, isSubItem: Bool = false) -> some View {
        let unitScale = isSubItem ? max(entry.mealQuantity ?? 1, 0.0001) : 1
        let displayQuantity = entry.quantity / unitScale
        let displayCalories = entry.calories / unitScale
        let displayProtein = entry.protein / unitScale
        let displayCarbs = entry.carbs / unitScale
        let displayFat = entry.fat / unitScale

        return HStack {
            if isSubItem {
                Circle()
                    .fill(Color.neonGreen.opacity(0.4))
                    .frame(width: 4, height: 4)
                    .padding(.trailing, 4)
            }
            VStack(alignment: .leading, spacing: 2) {
                Text(entry.itemName)
                    .font(isSubItem ? .caption : .subheadline)
                    .foregroundStyle(isSubItem ? Color.white.opacity(0.75) : Color.white)
                Text("\(compactNumberText(displayQuantity)) \(entry.unit ?? "serving")")
                    .font(.caption2)
                    .foregroundStyle(Color.mutedText)
            }
            Spacer()
            VStack(alignment: .trailing, spacing: 2) {
                Text("\(Int(displayCalories)) kcal")
                    .font(isSubItem ? .caption : .subheadline)
                    .foregroundStyle(isSubItem ? Color.white.opacity(0.6) : Color.white)
                Text(macroBreakdownText(protein: displayProtein, carbs: displayCarbs, fat: displayFat) + " | " + fiberLabel(entry.fiber.map { $0 / unitScale }))
                    .font(.caption2)
                    .foregroundStyle(Color.mutedText)
                    .lineLimit(1)
                    .minimumScaleFactor(0.75)
            }
        }
    }

    // MARK: - Edit Entry Sheet

    private func beginEditEntry(_ entry: Entry) {
        editingEntry = entry
        copyTargetDate = accountCalendar.startOfDay(for: AppClock.now)
        editItemName = entry.itemName
        editQuantity = "\(entry.quantity)"
        editUnit = entry.unit ?? "serving"
        editEntryCal = "\(Int(entry.calories))"
        editEntryProtein = "\(Int(entry.protein))"
        editEntryCarbs = "\(Int(entry.carbs))"
        editEntryFat = "\(Int(entry.fat))"
        editEntryFiber = entry.fiber.map { String($0) } ?? ""
        editEntryDate = parseISO(entry.consumedAt)
        editSaveError = nil
        saveEditedEntryAsQuickAdd = false
        origQuantity = entry.quantity
        origCal = entry.calories
        origProtein = entry.protein
        origCarbs = entry.carbs
        origFat = entry.fat
        origFiber = entry.fiber
    }

    private func editEntrySheet(entry: Entry) -> some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 16) {
                    DatePicker("Logged At", selection: $editEntryDate)
                        .datePickerStyle(.compact)

                    editEntryField("Item Name", text: $editItemName, keyboard: .default)

                    HStack(spacing: 12) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Quantity")
                                .font(.caption)
                                .foregroundStyle(Color.mutedText)
                            TextField("Quantity", text: $editQuantity)
                                .textFieldStyle(.roundedBorder)
                                .keyboardType(.decimalPad)
                                .onChange(of: editQuantity) { _, newValue in
                                    scaleEntryMacros(newQuantityStr: newValue)
                                }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)

                        editEntryField("Unit", text: $editUnit, keyboard: .default)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)

                    macroFieldGrid(
                        calories: $editEntryCal,
                        protein: $editEntryProtein,
                        carbs: $editEntryCarbs,
                        fat: $editEntryFat,
                        fiber: $editEntryFiber,
                        keyboard: .numberPad
                    )

                    Toggle("Save as Quick Add", isOn: $saveEditedEntryAsQuickAdd)
                        .font(.subheadline)
                        .tint(Color.neonGreen)

                    if canCopyToToday(entry) {
                        copyDatePicker(source: entry)
                        Button("Copy to date") { Task { await copyEditedEntryToToday(targetDate: copyTargetDate) } }
                            .buttonStyle(.bordered).disabled(isSaving)
                        Button {
                            Task { await copyEditedEntryToToday() }
                        } label: {
                            Label("Copy to Today", systemImage: "doc.on.doc")
                                .font(.subheadline)
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.bordered)
                        .tint(Color.neonCyan)
                        .disabled(isSaving)
                    }

                    if editingEntry?.mealGroup != nil {
                        Button {
                            if let entry = editingEntry {
                                Task {
                                    await removeFromGroup(entryId: entry.id)
                                    editingEntry = nil
                                }
                            }
                        } label: {
                            Label("Remove from Meal", systemImage: "arrow.up.right.square")
                                .font(.subheadline)
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.bordered)
                        .tint(Color.neonYellow)
                        .disabled(isSaving)
                    }

                    if let editSaveError {
                        Text(editSaveError)
                            .font(.callout)
                            .foregroundStyle(Color.neonPink)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }

                    HStack(spacing: 12) {
                        Button(role: .destructive) {
                            if let entry = editingEntry {
                                Task {
                                    guard await deleteEntry(entry.id) else { return }
                                    editingEntry = nil
                                }
                            }
                        } label: {
                            Text("Delete")
                                .font(.headline)
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(.red)
                        .disabled(isSaving)

                        Button {
                            Task { await saveEditedEntry() }
                        } label: {
                            if isSaving {
                                ProgressView().frame(maxWidth: .infinity)
                            } else {
                                Text("Save").font(.headline).frame(maxWidth: .infinity)
                            }
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(Color.neonCyan)
                        .disabled(isSaving)
                    }
                }
                .padding()
            }
            .scrollIndicators(.hidden)
            .scrollDismissesKeyboard(.interactively)
            .background(Color.deepBg)
            .navigationTitle("Edit Entry")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { editingEntry = nil }.disabled(isSaving)
                }
            }
        }
        .presentationDetents([.medium, .large])
        .presentationContentInteraction(.scrolls)
        .interactiveDismissDisabled(isSaving)
    }

    /// When quantity changes, auto-scale macros proportionally
    private func scaleEntryMacros(newQuantityStr: String) {
        guard let newQty = Double(newQuantityStr), origQuantity > 0 else { return }
        let scale = newQty / origQuantity
        editEntryCal = "\(Int(origCal * scale))"
        editEntryProtein = "\(Int(origProtein * scale))"
        editEntryCarbs = "\(Int(origCarbs * scale))"
        editEntryFat = "\(Int(origFat * scale))"
        editEntryFiber = origFiber.map { String($0 * scale) } ?? ""
    }

    private func editEntryField(_ label: String, text: Binding<String>, keyboard: UIKeyboardType) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(label)
                .font(.caption)
                .foregroundStyle(Color.mutedText)
            TextField(label, text: text)
                .textFieldStyle(.roundedBorder)
                .keyboardType(keyboard)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func compactEditEntryField(_ label: String, text: Binding<String>, keyboard: UIKeyboardType) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label)
                .font(.caption2)
                .foregroundStyle(Color.mutedText)
            TextField(label, text: text)
                .textFieldStyle(.roundedBorder)
                .keyboardType(keyboard)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func compactMacroFieldGrid(
        calories: Binding<String>,
        protein: Binding<String>,
        carbs: Binding<String>,
        fat: Binding<String>,
        fiber: Binding<String>,
        keyboard: UIKeyboardType
    ) -> some View {
        VStack(spacing: 8) {
            HStack(spacing: 10) {
                compactEditEntryField("Calories", text: calories, keyboard: keyboard)
                compactEditEntryField("Protein (g)", text: protein, keyboard: keyboard)
            }

            HStack(spacing: 10) {
                compactEditEntryField("Carbs (g)", text: carbs, keyboard: keyboard)
                compactEditEntryField("Fat (g)", text: fat, keyboard: keyboard)
            }
            compactEditEntryField("Fiber (g; blank = unknown)", text: fiber, keyboard: .decimalPad)
        }
    }

    private func macroFieldGrid(
        calories: Binding<String>,
        protein: Binding<String>,
        carbs: Binding<String>,
        fat: Binding<String>,
        fiber: Binding<String>,
        keyboard: UIKeyboardType,
        fiberEditable: Bool = true
    ) -> some View {
        VStack(spacing: 12) {
            HStack(spacing: 12) {
                editEntryField("Calories", text: calories, keyboard: keyboard)
                editEntryField("Protein (g)", text: protein, keyboard: keyboard)
            }

            HStack(spacing: 12) {
                editEntryField("Carbs (g)", text: carbs, keyboard: keyboard)
                editEntryField("Fat (g)", text: fat, keyboard: keyboard)
            }
            editEntryField("Fiber (g; blank = unknown)", text: fiber, keyboard: .decimalPad)
                .disabled(!fiberEditable)
            if !fiberEditable {
                Text("Fiber is calculated from the meal’s foods. Edit individual foods when logging the meal.")
                    .font(.caption).foregroundStyle(.secondary)
            }
        }
    }

    // MARK: - Edit Meal Sheet

    private func beginEditMeal(items: [Entry]) {
        guard let first = items.first, let mealGroup = first.mealGroup else { return }
        editMealDate = parseISO(first.consumedAt)
        editMealName = first.mealName ?? "Meal"
        editMealQuantity = "\(first.mealQuantity ?? 1)"
        editMealUnit = first.mealUnit ?? "serving"
        copyTargetDate = accountCalendar.startOfDay(for: AppClock.now)
        editSaveError = nil
        saveEditedMealAsQuickAdd = false
        editingMeal = EditingMealContext(
            mealGroup: mealGroup,
            items: items,
            originalQuantity: first.mealQuantity ?? 1
        )
    }

    private func editMealSheet(meal: EditingMealContext) -> some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 16) {
                    editEntryField("Meal Name", text: $editMealName, keyboard: .default)
                    DatePicker("Meal date and time", selection: $editMealDate)
                    Text("Changing this moves every item in the meal to the selected time.")
                        .font(.caption)
                        .foregroundStyle(Color.mutedText)

                    HStack(spacing: 12) {
                        VStack(alignment: .leading, spacing: 4) {
                            Text("Quantity")
                                .font(.caption)
                                .foregroundStyle(Color.mutedText)
                            TextField("Quantity", text: $editMealQuantity)
                                .textFieldStyle(.roundedBorder)
                                .keyboardType(.decimalPad)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)

                        editEntryField("Unit", text: $editMealUnit, keyboard: .default)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)

                    // Preview scaled totals
                    if let scale = mealScaleFactor(for: meal) {
                        let totalCal = meal.items.reduce(0) { $0 + $1.calories }
                        let totalP = meal.items.reduce(0) { $0 + $1.protein }
                        let totalC = meal.items.reduce(0) { $0 + $1.carbs }
                        let totalF = meal.items.reduce(0) { $0 + $1.fat }

                        VStack(spacing: 8) {
                            if abs(scale - 1.0) > 0.001 {
                                HStack {
                                    Text("Scaled totals")
                                        .font(.caption.bold())
                                        .foregroundStyle(Color.mutedText)
                                    Spacer()
                                    Text("\(String(format: "%.1f", scale))x")
                                        .font(.caption.bold())
                                        .foregroundStyle(Color.neonYellow)
                                }
                            }
                            HStack(spacing: 16) {
                                scaledChip("Cal", value: totalCal * scale, color: .neonYellow)
                                scaledChip("P", value: totalP * scale, color: .neonGreen)
                                scaledChip("C", value: totalC * scale, color: .neonCyan)
                                scaledChip("F", value: totalF * scale, color: .neonPink)
                            }
                            Text(fiberLabel(sumFiber(meal.items.map(\.fiber)).map { $0 * scale }))
                                .font(.caption)
                                .foregroundStyle(Color.mutedText)
                        }
                        .padding()
                        .background(Color.panelBg)
                        .cornerRadius(10)
                    }

                    // Sub-items list
                    VStack(alignment: .leading, spacing: 4) {
                        Text("Items in this meal")
                            .font(.caption.bold())
                            .foregroundStyle(Color.mutedText)
                        ForEach(meal.items) { entry in
                            HStack {
                                Circle()
                                    .fill(Color.neonGreen.opacity(0.4))
                                    .frame(width: 4, height: 4)
                                Text(entry.itemName)
                                    .font(.caption)
                                Spacer()
                                Text("\(Int(entry.calories)) kcal")
                                    .font(.caption2)
                                    .foregroundStyle(Color.mutedText)
                            }
                            .padding(.vertical, 2)
                        }
                    }
                    .padding()
                    .background(Color.panelBg)
                    .cornerRadius(10)

                    Toggle("Save as Quick Add", isOn: $saveEditedMealAsQuickAdd)
                        .font(.subheadline)
                        .tint(Color.neonGreen)

                    if let first = meal.first, canCopyToToday(first) {
                        copyDatePicker(source: first)
                        Button("Copy to date") { Task { await copyEditedMealToToday(meal, targetDate: copyTargetDate) } }
                            .buttonStyle(.bordered).disabled(isSaving)
                        Button {
                            Task { await copyEditedMealToToday(meal) }
                        } label: {
                            Label("Copy to Today", systemImage: "doc.on.doc")
                                .font(.subheadline)
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.bordered)
                        .tint(Color.neonCyan)
                        .disabled(isSaving)
                    }

                    if let editSaveError {
                        Text(editSaveError)
                            .font(.callout)
                            .foregroundStyle(Color.neonPink)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }

                    HStack(spacing: 12) {
                        Button(role: .destructive) {
                            Task { await deleteEditedMeal(meal) }
                        } label: {
                            Label("Delete", systemImage: "trash")
                                .font(.headline)
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.bordered)
                        .tint(Color.neonPink)
                        .disabled(isSaving)

                        Button {
                            Task {
                                await splitMeal(mealGroup: meal.mealGroup)
                                editingMeal = nil
                            }
                        } label: {
                            Label("Split", systemImage: "rectangle.split.3x1")
                                .font(.headline)
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.bordered)
                        .tint(Color.neonYellow)
                        .disabled(isSaving)
                        .disabled(isSaving)

                        Button {
                            Task { await saveEditedMeal(meal) }
                        } label: {
                            if isSaving {
                                ProgressView().frame(maxWidth: .infinity)
                            } else {
                                Text("Save").font(.headline).frame(maxWidth: .infinity)
                            }
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(Color.neonGreen)
                        .disabled(isSaving)
                    }
                }
                .padding()
            }
            .scrollDismissesKeyboard(.interactively)
            .background(Color.deepBg)
            .navigationTitle("Edit Meal")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { editingMeal = nil }.disabled(isSaving)
                }
            }
        }
        .presentationDetents([.medium, .large])
        .presentationContentInteraction(.scrolls)
        .interactiveDismissDisabled(isSaving)
    }

    private func mealScaleFactor(for meal: EditingMealContext) -> Double? {
        guard let newQty = Double(editMealQuantity), meal.originalQuantity > 0 else { return nil }
        return newQty / meal.originalQuantity
    }

    private func scaledChip(_ label: String, value: Double, color: Color) -> some View {
        VStack(spacing: 2) {
            Text(label)
                .font(.caption2)
                .foregroundStyle(Color.mutedText)
            Text("\(Int(value))")
                .font(.subheadline.bold())
                .foregroundStyle(color)
        }
        .frame(maxWidth: .infinity)
    }

    private func normalizedUnit(_ unit: String) -> String {
        let trimmed = unit.trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? "serving" : trimmed
    }

    private func canCopyToToday(_ entry: Entry) -> Bool {
        accountCalendar.startOfDay(for: parseISO(entry.consumedAt)) < accountCalendar.startOfDay(for: AppClock.now)
    }

    private func copyDatePicker(source: Entry) -> some View {
        let first = accountCalendar.date(byAdding: .day, value: 1, to: accountCalendar.startOfDay(for: parseISO(source.consumedAt)))!
        let last = accountCalendar.startOfDay(for: AppClock.now)
        return VStack(alignment: .leading) {
            DatePicker("Copy saved entry to", selection: $copyTargetDate, in: first...max(first, last), displayedComponents: .date)
                .accessibilityIdentifier("copy-target-date")
                .environment(\.timeZone, accountTimeZone)
                .environment(\.calendar, accountCalendar)
                .disabled(isSaving)
            Text("Copies saved amounts and the original local time. Unsaved edits stay here.")
                .font(.caption).foregroundStyle(Color.mutedText)
        }
    }

    private func copyDay(_ date: Date, after source: Entry) throws -> String {
        let day = accountCalendar.startOfDay(for: date)
        guard day > accountCalendar.startOfDay(for: parseISO(source.consumedAt)),
              day <= accountCalendar.startOfDay(for: AppClock.now) else {
            throw APIError.serverError("Choose a date after the source day and no later than today.")
        }
        let formatter = DateFormatter()
        formatter.calendar = accountCalendar
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = accountTimeZone
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter.string(from: day)
    }

    private func editableWholeNumberBaseline(for value: Double) -> Double {
        Double(Int(value))
    }

    private func macroBreakdownText(protein: Double, carbs: Double, fat: Double, fiber: Double? = nil) -> String {
        "Protein \(Int(protein))g | Carbs \(Int(carbs))g | Fat \(Int(fat))g" + (fiber.map { " | Fiber \($0.formatted())g" } ?? "")
    }

    private func compactNumberText(_ value: Double) -> String {
        let rounded = value.rounded()
        if abs(value - rounded) < 0.001 {
            return "\(Int(rounded))"
        }
        return String(format: "%.1f", value)
    }

    // MARK: - Trend Section

    private var trendSummary: MacroTrendSummary {
        MacroTrendSummary(rows: trendData, scope: trendPeriod,
                          today: AppClock.now, timeZone: accountTimeZone)
    }

    private var trendSection: some View {
        VStack(spacing: 12) {
            AppSectionHeader(
                "Trend",
                subtitle: "Completed days only",
                systemImage: "chart.xyaxis.line"
            )

            Picker("Period", selection: $trendPeriod) {
                ForEach(trendPeriods, id: \.self) { p in
                    Text(p.capitalized).tag(p)
                }
            }
            .pickerStyle(.segmented)
            .accessibilityIdentifier("macro-trend-period")
            .onChange(of: trendPeriod) { _, _ in
                Task { await loadTrend() }
            }

            trendCoverage

            if trendLoadError {
                Button("Retry loading days") { Task { await loadTrend() } }
                    .font(.callout)
            }

            // Macro selector chips with averages
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(macroOptions, id: \.self) { macro in
                        macroChip(macro)
                    }
                }
            }

            if !trendSummary.rows(for: selectedTrendMacro).isEmpty {
                trendChart
            } else {
                VStack(spacing: 8) {
                    Text(selectedTrendMacro == "fiber" ? "No completed days with full fiber data" : "No completed days in this period")
                        .font(.subheadline.weight(.semibold))
                        .accessibilityIdentifier("macro-trend-empty")
                    Text(selectedTrendMacro == "fiber" ? "Fiber trends include completed days only when every food has fiber data. Unknown values are excluded." : "Mark a day complete when you’ve finished logging to include it in trends and averages.")
                        .font(.caption)
                    if targetForMacro(selectedTrendMacro) > 0 {
                        Text("Target: \(Int(targetForMacro(selectedTrendMacro))) \(selectedTrendMacro == "calories" ? "cal" : "g")")
                            .font(.caption)
                    }
                }
                .foregroundStyle(Color.mutedText)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 20)
            }
        }
    }

    private var trendCoverage: some View {
        let summary = trendSummary
        return VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 8) {
                Text("\(summary.completeDays) of \(summary.periodDays) days complete")
                    .font(.subheadline.weight(.semibold))
                    .accessibilityIdentifier("macro-trend-coverage-count")

                Spacer(minLength: 0)

                Button {
                    showReviewDays = true
                } label: {
                    Label("Review days", systemImage: "calendar")
                        .font(.caption.weight(.semibold))
                        .fixedSize()
                        .frame(minHeight: 44)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .foregroundStyle(Color.neonCyan)
                .disabled(trendLoadedScope != trendScope || trendLoad.isLoading || trendLoadError)
                .accessibilityIdentifier("macro-review-days")
            }
            ProgressView(value: Double(summary.completeDays), total: Double(summary.periodDays))
                .tint(Color.neonGreen)
                .accessibilityLabel("Completed-day coverage")
                .accessibilityValue("\(summary.completeDays) of \(summary.periodDays) days complete")
                .accessibilityIdentifier("macro-trend-coverage-progress")
            Text("\(summary.partialDays) partial · \(summary.unmarkedDays) unmarked")
                .font(.caption)
                .foregroundStyle(Color.mutedText)
                .accessibilityIdentifier("macro-trend-coverage-detail")
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func macroChip(_ macro: String) -> some View {
        let isSelected = selectedTrendMacro == macro
        let avg = trendSummary.average(for: macro)
        let unit = macro == "calories" ? "cal" : "g"

        return Button {
            selectedTrendMacro = macro
        } label: {
            VStack(spacing: 2) {
                Text(macro.capitalized)
                    .font(.caption2.bold())
                    .foregroundStyle(isSelected ? .white : Color.mutedText)
                if let avg {
                    Text("\(Int(avg)) \(unit)")
                        .font(.system(size: 13, weight: .bold, design: .monospaced))
                        .foregroundStyle(isSelected ? Color.neonGreen : Color.mutedText)
                } else {
                    Text("—")
                        .font(.system(size: 13, weight: .bold, design: .monospaced))
                        .foregroundStyle(Color.mutedText)
                }
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 8)
            .background(isSelected ? Color.white.opacity(0.08) : Color.clear)
            .overlay(
                RoundedRectangle(cornerRadius: 10)
                    .stroke(isSelected ? macroColor(macro).opacity(0.5) : Color.white.opacity(0.08), lineWidth: 1)
            )
            .cornerRadius(10)
        }
        .accessibilityIdentifier("macro-trend-chip-\(macro)")
        .accessibilityLabel("\(macro.capitalized) trend average")
        .accessibilityValue(avg.map { "\(Int($0)) \(unit)" } ?? "No completed days")
    }

    private var trendChart: some View {
        let rows = trendSummary.rows(for: selectedTrendMacro)
        let values = rows.map { valueForMacro($0, macro: selectedTrendMacro) }
        let targetValue = targetForMacro(selectedTrendMacro)
        let allValues = values + (targetValue > 0 ? [targetValue] : [])
        let minV = max(0, (allValues.min() ?? 0) * 0.8)
        let maxV = (allValues.max() ?? 0) * 1.1
        let range = max(maxV - minV, 1)
        let avg = values.reduce(0, +) / Double(max(values.count, 1))
        let unit = selectedTrendMacro == "calories" ? "cal" : "g"
        let axisLabelWidth: CGFloat = 36
        let xLabelIndices = trendXAxisLabelIndices(count: rows.count)
        let xLabelWidth: CGFloat = rows.count <= 7 ? 34 : 44

        let tickCount = 4
        let tickValues = (0...tickCount).map { i in
            minV + range * Double(i) / Double(tickCount)
        }

        return VStack(spacing: 8) {
            HStack(alignment: .top, spacing: 0) {
                VStack {
                    ForEach(tickValues.reversed(), id: \.self) { tick in
                        Text("\(Int(tick))")
                            .font(.system(size: 9, design: .monospaced))
                            .foregroundStyle(Color.mutedText)
                            .frame(maxHeight: .infinity, alignment: .trailing)
                    }
                }
                .frame(width: axisLabelWidth)
                .padding(.trailing, 4)

                let selectedTrendIndex = trendChartSelection
                let trendTint = macroColor(selectedTrendMacro)
                let trendMacro = selectedTrendMacro
                let trendCallouts = zip(rows, values).map { row, value in
                    ChartCalloutText(
                        value: ChartValueFormat.macro(value, macro: trendMacro),
                        date: ChartValueFormat.day(isoDay: row.day)
                    )
                }
                let trendPoint: (Int, CGSize) -> CGPoint? = { index, size in
                    guard values.indices.contains(index) else { return nil }
                    let stepX = size.width / CGFloat(max(values.count - 1, 1))
                    let x = values.count == 1 ? size.width / 2 : CGFloat(index) * stepX
                    let y = size.height - ((values[index] - minV) / range) * size.height
                    return CGPoint(x: x, y: y)
                }
                Canvas { context, size in
                    let chartWidth = size.width
                    let chartHeight = size.height
                    let stepX = chartWidth / CGFloat(max(values.count - 1, 1))

                    for tick in tickValues {
                        let y = chartHeight - ((tick - minV) / range) * chartHeight
                        var gridPath = Path()
                        gridPath.move(to: CGPoint(x: 0, y: y))
                        gridPath.addLine(to: CGPoint(x: chartWidth, y: y))
                        context.stroke(gridPath, with: .color(.white.opacity(0.04)), lineWidth: 0.5)
                    }

                    if targetValue > 0 {
                        let targetY = chartHeight - ((targetValue - minV) / range) * chartHeight
                        var targetPath = Path()
                        targetPath.move(to: CGPoint(x: 0, y: targetY))
                        targetPath.addLine(to: CGPoint(x: chartWidth, y: targetY))
                        context.stroke(targetPath, with: .color(Color.neonYellow.opacity(0.6)), style: StrokeStyle(lineWidth: 1, dash: [5, 5]))
                    }

                    let avgY = chartHeight - ((avg - minV) / range) * chartHeight
                    var avgPath = Path()
                    avgPath.move(to: CGPoint(x: 0, y: avgY))
                    avgPath.addLine(to: CGPoint(x: chartWidth, y: avgY))
                    context.stroke(avgPath, with: .color(Color.neonGreen.opacity(0.5)), style: StrokeStyle(lineWidth: 1, dash: [3, 3]))

                    var path = Path()
                    for (i, val) in values.enumerated() {
                        let x = values.count == 1 ? chartWidth / 2 : CGFloat(i) * stepX
                        let y = chartHeight - ((val - minV) / range) * chartHeight
                        if i == 0 { path.move(to: CGPoint(x: x, y: y)) }
                        else { path.addLine(to: CGPoint(x: x, y: y)) }
                    }
                    context.stroke(path, with: .color(macroColor(selectedTrendMacro)), lineWidth: 2)

                    for (i, val) in values.enumerated() {
                        let x = values.count == 1 ? chartWidth / 2 : CGFloat(i) * stepX
                        let y = chartHeight - ((val - minV) / range) * chartHeight
                        context.fill(Circle().path(in: CGRect(x: x - 3, y: y - 3, width: 6, height: 6)), with: .color(macroColor(selectedTrendMacro)))
                    }

                    if let selectedTrendIndex, let point = trendPoint(selectedTrendIndex, size) {
                        ChartSelectionStyle.drawSelectedDot(at: point, tint: trendTint, radius: 4, context: context)
                    }
                }
                .frame(height: 180)
                .accessibilityElement()
                .accessibilityIdentifier("macro-trend-series")
                .accessibilityLabel("\(selectedTrendMacro.capitalized) trend, completed days only")
                .chartSelection(
                    $trendChartSelection,
                    count: values.count,
                    resetID: "\(trendPeriod)-\(selectedTrendMacro)",
                    plotRect: { CGRect(origin: .zero, size: $0) },
                    anchor: trendPoint,
                    callout: { trendCallouts.indices.contains($0) ? trendCallouts[$0] : nil },
                    tint: trendTint,
                    accessibilitySummary: rows.map { "\($0.day): \(Int(valueForMacro($0, macro: selectedTrendMacro))) \(unit)" }.joined(separator: "; "),
                    descriptor: ChartAccessibilityDescriptor(
                        title: "\(selectedTrendMacro.capitalized) trend",
                        yTitle: unit,
                        isContinuous: true,
                        values: values.map { Optional($0) },
                        callouts: trendCallouts
                    )
                )
            }
            .frame(height: 180)

            HStack(spacing: 0) {
                Color.clear
                    .frame(width: axisLabelWidth)
                    .padding(.trailing, 4)

                HStack(spacing: 0) {
                    ForEach(Array(xLabelIndices.enumerated()), id: \.element) { position, index in
                        if position > 0 {
                            Spacer(minLength: 0)
                        }

                        Text(trendDateLabel(rows[index].day))
                            .font(.system(size: 9, design: .monospaced))
                            .foregroundStyle(Color.mutedText)
                            .frame(
                                width: xLabelWidth,
                                alignment: trendXAxisLabelAlignment(position: position, count: xLabelIndices.count)
                            )
                    }
                }
                .frame(maxWidth: .infinity)
            }
            .accessibilityHidden(true)

            HStack(spacing: 16) {
                HStack(spacing: 6) {
                    legendSwatch(color: Color.neonGreen, dashed: true)
                    Text("Avg: \(Int(avg)) \(unit)")
                        .accessibilityIdentifier("macro-trend-average")
                        .font(.caption2)
                        .foregroundStyle(Color.neonGreen)
                }

                if targetValue > 0 {
                    HStack(spacing: 6) {
                        legendSwatch(color: Color.neonYellow, dashed: true)
                        Text("Target: \(Int(targetValue)) \(unit)")
                            .font(.caption2)
                            .foregroundStyle(Color.neonYellow)
                    }
                }
            }
        }
        .appSurface(.standard)
    }

    private func legendSwatch(color: Color, dashed: Bool) -> some View {
        Canvas { context, size in
            var path = Path()
            path.move(to: CGPoint(x: 0, y: size.height / 2))
            path.addLine(to: CGPoint(x: size.width, y: size.height / 2))
            let style = dashed ? StrokeStyle(lineWidth: 2, dash: [3, 2]) : StrokeStyle(lineWidth: 2)
            context.stroke(path, with: .color(color), style: style)
        }
        .frame(width: 14, height: 10)
    }

    // MARK: - Edit Targets Sheet

    private var editTargetsSheet: some View {
        let canSave = canSaveMacroTargets

        return NavigationStack {
            ScrollView {
                VStack(spacing: 16) {
                    targetField("Calories (kcal)", text: $editCalories)
                    targetField("Protein (g)", text: $editProtein)
                    targetField("Carbs (g)", text: $editCarbs)
                    targetField("Fat (g)", text: $editFat)
                    targetField("Fiber (g)", text: $editFiber)
                    Text("Daily guideline; fiber is included in carbohydrate totals.").font(.caption).foregroundStyle(Color.mutedText)

                    Button {
                        Task { await saveTargets() }
                    } label: {
                        if isSavingTargets {
                            ProgressView().frame(maxWidth: .infinity)
                        } else {
                            Text("Save Targets").font(.headline).frame(maxWidth: .infinity)
                        }
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(canSave ? Color.neonCyan : .gray)
                    .disabled(!canSave)

                    Button(role: .destructive) {
                        Task { await clearTargets() }
                    } label: {
                        Text("Clear Targets").font(.headline).frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.bordered)
                    .disabled(!hasMacroTargets || isSavingTargets)

                    Spacer(minLength: 0)
                }
                .padding()
            }
            .scrollDismissesKeyboard(.interactively)
            .navigationTitle("Edit Targets")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { showEditTargets = false }
                }
            }
        }
        .presentationDetents([.medium])
        .presentationContentInteraction(.scrolls)
    }

    private var canSaveMacroTargets: Bool {
        guard !isSavingTargets, validFiberText(editFiber) else { return false }
        guard let targets = dashboard?.targets else { return false }
        guard let calories = Double(editCalories.trimmingCharacters(in: .whitespacesAndNewlines)), calories > 0,
              let protein = Double(editProtein.trimmingCharacters(in: .whitespacesAndNewlines)), protein >= 0,
              let carbs = Double(editCarbs.trimmingCharacters(in: .whitespacesAndNewlines)), carbs >= 0,
              let fat = Double(editFat.trimmingCharacters(in: .whitespacesAndNewlines)), fat >= 0 else {
            return false
        }

        return abs(calories - targets.calories) > 0.001 ||
            abs(protein - targets.protein) > 0.001 ||
            abs(carbs - targets.carbs) > 0.001 ||
            abs(fat - targets.fat) > 0.001 || abs((Double(editFiber) ?? 0) - (targets.fiber ?? 0)) > 0.001
    }

    private var hasMacroTargets: Bool {
        guard let targets = dashboard?.targets else { return false }
        return targets.calories > 0 || targets.protein > 0 || targets.carbs > 0 || targets.fat > 0
    }

    private func populateMacroTargetFields(from targets: MacroTargets) {
        editCalories = macroTargetEditText(targets.calories)
        editProtein = macroTargetEditText(targets.protein)
        editCarbs = macroTargetEditText(targets.carbs)
        editFat = macroTargetEditText(targets.fat)
        editFiber = macroTargetEditText(targets.fiber ?? 0)
    }

    private func macroTargetEditText(_ target: Double) -> String {
        target > 0 ? "\(Int(target))" : ""
    }

    private func targetField(_ label: String, text: Binding<String>) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(label)
                .font(.caption)
                .foregroundStyle(Color.mutedText)
            TextField(label, text: text)
                .textFieldStyle(.roundedBorder)
                .keyboardType(.numberPad)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    // MARK: - Add Sheet (combined meal entry + quick add)

    private var addSheet: some View {
        GeometryReader { geometry in
            NavigationStack {
                ScrollViewReader { proxy in
                    ScrollView {
                        Color.clear
                            .frame(height: 1)
                            .id(addSheetTopAnchor)

                        Group {
                            if showParsed {
                                parsedResultsView
                                    .padding()
                            } else {
                                addInputView
                            }
                        }
                        .background(Color.deepBg)
                        .onChange(of: showParsed) { _, _ in
                            resetAddSheetScroll(proxy)
                        }
                    }
                    .scrollDismissesKeyboard(.interactively)
                    .background(Color.deepBg)
                    .navigationTitle(showParsed ? "Confirm Meal" : "Log Meal")
                    .navigationBarTitleDisplayMode(.inline)
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) {
                            Button(showParsed ? "Back" : "Cancel") {
                                if showParsed {
                                    showParsed = false
                                    parsedItems = []
                                    parsedMealName = nil
                                } else {
                                    showAddSheet = false
                                    mealText = ""
                                    quickMealQueue = []
                                    quickMealName = ""
                                    recentlyQueuedQuickTemplateId = nil
                                    showQuickMealNamePrompt = false
                                }
                            }
                        }
                    }
                    .sheet(isPresented: $showManualEntry) { manualEntrySheet }
                    .sheet(isPresented: $showEditParsedItem) {
                        editParsedItemSheet
                    }
                    .sheet(item: $editingQuickMealQueueItem) { item in
                        editQuickMealQueueItemSheet(item)
                    }
                    .sheet(item: $editingQuickTemplate) { template in
                        editQuickAddSheet(template)
                    }
                    .alert("Name Meal", isPresented: $showQuickMealNamePrompt) {
                        TextField("Meal name", text: $quickMealName)
                            .textInputAutocapitalization(.words)
                            .disableAutocorrection(false)

                        Button("Cancel", role: .cancel) {}
                        Button("Save") {
                            let mealName = quickMealName
                            Task { await saveQueuedQuickMeal(mealName: mealName) }
                        }
                        .disabled(quickMealName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || isSaving)
                    } message: {
                        Text("Give this quick-add meal a name before saving.")
                    }
                    .sheet(isPresented: $showCamera) {
                        CameraPicker { image, imageDataUrl in
                            addMealImageAttachment(imageDataUrl: imageDataUrl, previewImage: image, label: "Camera")
                        } onError: { message in
                            errorMessage = message
                        }
                    }
                    .sheet(isPresented: $showBarcodeScanner) {
                        BarcodeScannerView { code in
                            Task { await lookupBarcode(code) }
                        } onError: { message in
                            showBarcodeScanner = false
                            errorMessage = message
                        }
                        .ignoresSafeArea()
                    }
                }
            }
            .overlay(alignment: .top) {
                quickMealQueueFloatingOverlay(topPadding: geometry.safeAreaInsets.top)
            }
            .animation(.spring(response: 0.28, dampingFraction: 0.82), value: quickMealQueue.isEmpty)
        }
        .presentationDetents([.large])
        .presentationContentInteraction(.scrolls)
    }

    private func resetAddSheetScroll(_ proxy: ScrollViewProxy) {
        DispatchQueue.main.async {
            withAnimation(.easeOut(duration: 0.16)) {
                proxy.scrollTo(addSheetTopAnchor, anchor: .top)
            }
        }
    }

    private var addInputView: some View {
        VStack(spacing: 0) {
            VStack(spacing: 12) {
                DatePicker("Logged At", selection: $consumedAt)
                    .datePickerStyle(.compact)
                    .foregroundStyle(.white)
                    .simultaneousGesture(
                        TapGesture().onEnded {
                            isMealDescriptionFocused = false
                        }
                    )

                if !hasMealImage {
                    mealDescriptionField
                }

                HStack(spacing: 10) {
                    PhotosPicker(selection: $selectedPhotoItems, maxSelectionCount: max(1, maxMealImageAttachments - mealImageAttachments.count), matching: .images) {
                        mediaButtonLabel("Photo", systemImage: "photo")
                    }
                    .buttonStyle(.bordered)
                    .tint(Color.neonCyan)
                    .disabled(isLoadingImage || mealImageAttachments.count >= maxMealImageAttachments)
                    .onChange(of: selectedPhotoItems) { _, newItems in
                        Task { await loadSelectedPhotos(newItems) }
                    }

                    Button {
                        showCamera = true
                    } label: {
                        mediaButtonLabel("Camera", systemImage: "camera")
                    }
                    .buttonStyle(.bordered)
                    .tint(Color.neonCyan)
                    .disabled(!UIImagePickerController.isSourceTypeAvailable(.camera) || mealImageAttachments.count >= maxMealImageAttachments)

                    Button {
                        showBarcodeScanner = true
                    } label: {
                        mediaButtonLabel("Barcode", systemImage: "barcode.viewfinder")
                    }
                    .buttonStyle(.bordered)
                    .tint(Color.neonGreen)
                    .disabled(!UIImagePickerController.isSourceTypeAvailable(.camera) || isLookingUpBarcode)
                }

                if isLoadingImage || isLookingUpBarcode {
                    ProgressView(isLookingUpBarcode ? "Looking up barcode..." : "Preparing photo...")
                        .font(.caption)
                        .foregroundStyle(Color.mutedText)
                } else if hasMealImage {
                    mealImageAttachmentStrip
                }

                if hasMealImage {
                    mealDescriptionField
                }

                Button {
                    Task { await parseMeal() }
                } label: {
                    if isParsing {
                        ProgressView().frame(maxWidth: .infinity)
                    } else {
                        Text("Parse Meal").font(.headline).frame(maxWidth: .infinity)
                    }
                }
                .buttonStyle(.borderedProminent)
                .tint(Color.neonCyan)
                .disabled((mealText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && !hasMealImage) || isParsing || isLoadingImage)

                Button("Enter nutrition") {
                    manualDraft = ManualNutritionDraft()
                    manualDate = consumedAt
                    manualScope = accountScope
                    manualSaveQuickAdd = false
                    manualAttempted = false
                    manualError = nil
                    manualSuccess = nil
                    showManualEntry = true
                }
                .buttonStyle(.bordered)
                .tint(Color.neonCyan)
                .disabled(isParsing || isSaving)
                .accessibilityIdentifier("manual-entry-open")
                if let manualSuccess {
                    Text(manualSuccess).font(.caption).foregroundStyle(Color.neonGreen)
                        .accessibilityIdentifier("manual-entry-success")
                }
            }
            .padding()

            if isLoadingSavedItems || !quickTemplates.isEmpty || !quickSearchText.isEmpty {
                quickItemsSection
            }
        }
    }

    private var manualEntrySheet: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 16) {
                    Text("Enter nutrition totals for the whole portion below. Changing quantity does not scale these numbers.")
                        .font(.subheadline).foregroundStyle(Color.mutedText)
                    Group {
                        editEntryField("Item Name", text: $manualDraft.name, keyboard: .default)
                        (dynamicTypeSize.isAccessibilitySize ? AnyLayout(VStackLayout(spacing: 12)) : AnyLayout(HStackLayout(spacing: 12))) {
                            editEntryField("Quantity", text: $manualDraft.quantity, keyboard: .decimalPad)
                            editEntryField("Unit", text: $manualDraft.unit, keyboard: .default)
                        }
                        if dynamicTypeSize.isAccessibilitySize {
                            editEntryField("Calories", text: $manualDraft.calories, keyboard: .decimalPad)
                            editEntryField("Protein (g)", text: $manualDraft.protein, keyboard: .decimalPad)
                            editEntryField("Carbs (g)", text: $manualDraft.carbs, keyboard: .decimalPad)
                            editEntryField("Fat (g)", text: $manualDraft.fat, keyboard: .decimalPad)
                            editEntryField("Fiber (g; blank = unknown)", text: $manualDraft.fiber, keyboard: .decimalPad)
                        } else {
                            macroFieldGrid(calories: $manualDraft.calories, protein: $manualDraft.protein,
                                           carbs: $manualDraft.carbs, fat: $manualDraft.fat,
                                           fiber: $manualDraft.fiber, keyboard: .decimalPad)
                        }
                        if dynamicTypeSize.isAccessibilitySize {
                            VStack(alignment: .leading, spacing: 8) {
                                Text("Logged At").font(.caption).foregroundStyle(Color.mutedText)
                                DatePicker("Logged At", selection: $manualDate).labelsHidden()
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .environment(\.timeZone, accountTimeZone)
                        } else {
                            DatePicker("Logged At", selection: $manualDate)
                                .environment(\.timeZone, accountTimeZone)
                        }
                        Toggle("Save as Quick Add", isOn: $manualSaveQuickAdd)
                    }
                    .disabled(manualAttempted)
                    if let manualError {
                        Text(manualError).font(.subheadline).foregroundStyle(.red)
                            .accessibilityIdentifier("manual-entry-error")
                    }
                }.padding()
            }
            .scrollDismissesKeyboard(.interactively)
            .background(Color.deepBg)
            .navigationTitle("Enter nutrition")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(manualAttempted ? "Close" : "Cancel") { showManualEntry = false }
                        .disabled(manualSaving)
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(manualSaving ? "Saving…" : "Save") {
                        Task { await saveManualEntry() }
                    }
                    .disabled(manualAttempted)
                    .accessibilityIdentifier("manual-entry-save")
                }
            }
        }
        .onChange(of: manualDraft) { _, _ in
            if !manualAttempted { manualError = nil }
        }
        .interactiveDismissDisabled(manualSaving)
        .presentationDetents([.large])
    }

    @MainActor
    private func saveManualEntry() async {
        guard !manualAttempted, manualScope == accountScope else { return }
        let item: [String: Any]
        do { item = try manualDraft.item() }
        catch { manualError = error.localizedDescription; return }
        let scope = manualScope
        let timestamp = ISO8601DateFormatter().string(from: manualDate)
        var savedItem = item
        savedItem["name"] = savedItem.removeValue(forKey: "itemName")
        savedItem.removeValue(forKey: "needsReview")
        let saveItems = manualSaveQuickAdd ? [savedItem] : []
        manualAttempted = true
        manualSaving = true
        manualError = nil
        defer { manualSaving = false }
        do {
            try await api.saveMealEntries(items: [item], consumedAt: timestamp, source: "manual",
                                          sourceDetail: "Entered nutrition totals", saveItems: saveItems)
            guard scope == accountScope else { return }
            showManualEntry = false
            manualSuccess = "Nutrition entry saved. Pending logs sync when connected."
            await loadDashboard()
            if !saveItems.isEmpty { await loadSavedItems() }
        } catch {
            guard scope == accountScope else { return }
            // The API journals before sending and retains uncertain/rejected attempts.
            // Recovery retries that journal's UUID; a second Save must not create one.
            manualError = "Could not confirm this save. Check Pending Logs in Settings before entering it again. \(error.localizedDescription)"
        }
    }

    private var mealDescriptionField: some View {
        TextField(mealDescriptionPlaceholder, text: $mealText, axis: .vertical)
            .textFieldStyle(.roundedBorder)
            .lineLimit(3...6)
            .focused($isMealDescriptionFocused)
    }

    private var mealImageAttachmentStrip: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 10) {
                ForEach(mealImageAttachments) { attachment in
                    ZStack(alignment: .topTrailing) {
                        Group {
                            if let image = attachment.previewImage {
                                Image(uiImage: image)
                                    .resizable()
                                    .scaledToFill()
                            } else {
                                Image(systemName: "photo")
                                    .font(.title2)
                                    .foregroundStyle(Color.neonCyan)
                                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                                    .background(Color.panelBg)
                            }
                        }
                        .frame(width: 92, height: 92)
                        .clipShape(RoundedRectangle(cornerRadius: 10))
                        .overlay(
                            RoundedRectangle(cornerRadius: 10)
                                .stroke(Color.neonCyan.opacity(0.24), lineWidth: 1)
                        )

                        Button {
                            removeMealImageAttachment(id: attachment.id)
                        } label: {
                            Image(systemName: "xmark.circle.fill")
                                .font(.title3)
                                .symbolRenderingMode(.palette)
                                .foregroundStyle(.white, Color.neonPink)
                        }
                        .padding(5)
                        .accessibilityLabel("Remove \(attachment.label)")
                    }
                    .frame(width: 92, height: 92)
                }
            }
            .padding(.vertical, 2)
        }
    }

    private func mediaButtonLabel(_ title: String, systemImage: String) -> some View {
        Label {
            Text(title)
                .lineLimit(1)
                .minimumScaleFactor(0.75)
        } icon: {
            Image(systemName: systemImage)
        }
        .font(.subheadline)
        .frame(maxWidth: .infinity, minHeight: 34)
    }

    @ViewBuilder
    private func quickMealQueueFloatingOverlay(topPadding: CGFloat) -> some View {
        if !showParsed && !quickMealQueue.isEmpty {
            Group {
                if dynamicTypeSize.isAccessibilitySize {
                    ScrollView {
                        quickMealQueueSection
                    }
                    .accessibilityIdentifier("quick-meal-queue")
                    .scrollDismissesKeyboard(.interactively)
                } else {
                    quickMealQueueSection
                }
            }
                .padding(.horizontal, 12)
                .padding(.top, max(topPadding, 8))
                .padding(.bottom, 8)
                .frame(maxWidth: .infinity)
                .background(Color.deepBg.opacity(0.96))
                .transition(.move(edge: .top).combined(with: .opacity))
                .zIndex(2)
        }
    }

    @ViewBuilder
    private var quickItemsSection: some View {
        let display = quickTemplateDisplay()
        let visibleTemplates = display.items

        VStack(spacing: 0) {
            Divider()

            VStack(spacing: 10) {
                HStack(spacing: 10) {
                    Text("Quick Items")
                        .font(.subheadline.bold())
                        .foregroundStyle(Color.mutedText)

                    Spacer()

                    Text("Multiplier")
                        .font(.caption)
                        .foregroundStyle(Color.mutedText)

                    TextField("1", text: $quickMultiplier)
                        .accessibilityIdentifier("quick-multiplier")
                        .accessibilityLabel("Quick item multiplier")
                        .textFieldStyle(.roundedBorder)
                        .keyboardType(.decimalPad)
                        .multilineTextAlignment(.center)
                        .frame(width: 58)
                }

                HStack(spacing: 6) {
                    ForEach(QuickAddMultiplierShortcut.allCases) { shortcut in
                        let isSelected = shortcut.isSelected(multiplierText: quickMultiplier)
                        Button {
                            quickMultiplier = shortcut.rawValue
                        } label: {
                            Text(shortcut.label)
                                .font(.subheadline.weight(.semibold))
                                .frame(minWidth: 44, minHeight: 32)
                                .padding(.horizontal, 8)
                                .foregroundStyle(isSelected ? Color.neonCyan : Color.mutedText)
                                .background(
                                    RoundedRectangle(cornerRadius: 8)
                                        .fill(isSelected ? Color.neonCyan.opacity(0.18) : Color.panelBg)
                                )
                                .overlay(
                                    RoundedRectangle(cornerRadius: 8)
                                        .strokeBorder(isSelected ? Color.neonCyan : Color.clear, lineWidth: 1)
                                )
                                // Keep a full touch target around the compact visual control.
                                .padding(.vertical, 6)
                                .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel(shortcut.accessibilityLabel)
                        .accessibilityAddTraits(isSelected ? .isSelected : [])
                        .accessibilityIdentifier("quick-multiplier-\(shortcut.rawValue)")
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .disabled(isSaving)

                Picker("Quick Add source", selection: $quickSourceFilter) {
                    ForEach(QuickAddSourceFilter.allCases) { source in
                        Text(source.rawValue).tag(source)
                    }
                }
                .pickerStyle(.segmented)
                .accessibilityIdentifier("quick-source-filter")

                HStack(spacing: 8) {
                    Image(systemName: "magnifyingglass")
                        .font(.subheadline)
                        .foregroundStyle(Color.mutedText)

                    TextField("Search quick entries", text: $quickSearchText)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                }
                .padding(.horizontal, 10)
                .padding(.vertical, 8)
                .background(Color.panelBg.opacity(0.8))
                .clipShape(RoundedRectangle(cornerRadius: 10))
            }
            .padding(.horizontal)
            .padding(.vertical, 10)

            if isLoadingSavedItems && visibleTemplates.isEmpty {
                HStack(spacing: 10) {
                    ProgressView()
                    Text("Loading quick entries...")
                        .font(.caption)
                        .foregroundStyle(Color.mutedText)
                }
                .frame(maxWidth: .infinity)
                .padding()
            } else if visibleTemplates.isEmpty {
                Text(quickSearchText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "No \(quickSourceFilter == .all ? "quick" : quickSourceFilter.rawValue.lowercased()) entries yet." : "No matching quick entries.")
                    .font(.caption)
                    .foregroundStyle(Color.mutedText)
                    .frame(maxWidth: .infinity)
                    .padding()
            } else {
                LazyVStack(spacing: 0) {
                    ForEach(visibleTemplates) { template in
                        quickAddRow(template)

                        if template.id != visibleTemplates.last?.id {
                            Divider()
                                .padding(.leading, 16)
                        }
                    }
                }

                if display.hasMore {
                    Text(
                        display.isSearching
                            ? "Showing the first \(quickItemsVisibleLimit) matches. Keep typing to narrow results."
                            : "Showing recent quick items. Search to narrow the full list."
                    )
                        .font(.caption2)
                        .foregroundStyle(Color.mutedText)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.horizontal)
                        .padding(.top, 8)
                }
            }

        }
        .padding(.bottom, 12)
    }

    private func quickAddRow(_ template: QuickAddTemplate) -> some View {
        let isRecentlyQueued = recentlyQueuedQuickTemplateId == template.id
        let portion = template.portion(multiplierText: quickMultiplier)
        let titleLayout = dynamicTypeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4))
            : AnyLayout(HStackLayout(spacing: 5))
        let preview = portion.map {
            "\($0.quantity.formatted(.number.precision(.significantDigits(1...6)))) \(template.unit) · \(Int($0.calories)) kcal | \(macroBreakdownText(protein: $0.protein, carbs: $0.carbs, fat: $0.fat)) | \(fiberLabel($0.fiber))\(template.sourceDetail?.contains("fiber_estimate:") == true ? " (estimated)" : "")"
        } ?? "Enter a valid multiplier greater than 0."

        return HStack(spacing: 10) {
            Button {
                addQuickTemplateToQueue(template)
            } label: {
                HStack(spacing: 10) {
                    VStack(alignment: .leading, spacing: 2) {
                        titleLayout {
                            Text(template.name)
                                .font(.subheadline)
                                .foregroundStyle(.primary)
                                .lineLimit(dynamicTypeSize.isAccessibilitySize ? nil : 1)

                            if !template.isSaved {
                                Text("recent")
                                    .font(.caption2.bold())
                                    .foregroundStyle(Color.neonYellow)
                                    .lineLimit(1)
                            }

                            if template.isMeal {
                                Text("\(template.components.count) items")
                                    .font(.caption2.bold())
                                    .foregroundStyle(Color.neonGreen)
                                    .lineLimit(1)
                            }
                        }

                        Text(preview)
                            .font(.caption2)
                            .foregroundStyle(Color.mutedText)
                            .fixedSize(horizontal: false, vertical: true)

                        if let lastUsed = template.lastUsedText(now: AppClock.now) {
                            Text(lastUsed)
                                .font(.caption2)
                                .foregroundStyle(Color.mutedText)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }

                    Spacer(minLength: 8)

                    VStack(alignment: .trailing, spacing: 2) {
                        Image(systemName: isRecentlyQueued ? "checkmark.circle.fill" : "plus.circle.fill")
                            .font(.system(size: 20))
                            .foregroundStyle(isRecentlyQueued ? Color.neonGreen : Color.neonCyan)
                            .scaleEffect(isRecentlyQueued ? 1.18 : 1.0)
                            .animation(.spring(response: 0.22, dampingFraction: 0.58), value: isRecentlyQueued)

                        if isRecentlyQueued {
                            Text("Added")
                                .font(.caption2.bold())
                                .foregroundStyle(Color.neonGreen)
                                .lineLimit(1)
                        }
                    }
                }
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Add \(template.name) to meal queue")
            .accessibilityValue(preview)
            .disabled(portion == nil)

            Button {
                beginEditQuickAdd(template)
            } label: {
                Image(systemName: "pencil")
                    .font(.system(size: 17))
                    .foregroundStyle(Color.neonYellow)
                    .frame(width: 28, height: 28)
            }
            .buttonStyle(.plain)
        }
        .padding(.horizontal)
        .padding(.vertical, 8)
        .frame(minHeight: 54)
    }

    private var quickMealQueueSection: some View {
        let totals = quickMealQueueTotals
        let mealUnitContext = queuedMealUnitContext()
        let headerLayout = dynamicTypeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8))
            : AnyLayout(HStackLayout(spacing: 8))
        let actionLayout = dynamicTypeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(spacing: 10))
            : AnyLayout(HStackLayout(spacing: 10))
        let queueLabel = mealUnitContext.map {
            "\(compactNumberText($0.quantity)) \($0.unit) queued"
        } ?? "\(quickMealQueue.count) item\(quickMealQueue.count == 1 ? "" : "s") queued"

        return VStack(alignment: .leading, spacing: 10) {
            headerLayout {
                Label(queueLabel, systemImage: "tray.full")
                    .font(.subheadline.bold())
                    .foregroundStyle(Color.neonGreen)

                if !dynamicTypeSize.isAccessibilitySize { Spacer() }

                Text("\(Int(totals.calories)) kcal")
                    .font(.subheadline.bold())
                    .foregroundStyle(Color.neonYellow)
            }

            if let mealUnitContext {
                Text("Ingredients shown per 1 \(mealUnitContext.unit)")
                    .font(.caption2)
                    .foregroundStyle(Color.mutedText)
            }

            if quickMealQueue.count > 3 {
                ScrollView {
                    quickMealQueueRows
                }
                .frame(maxHeight: 156)
            } else {
                quickMealQueueRows
            }

            Text(fiberLabel(sumFiber(quickMealQueue.map(\.fiber))))
                .font(.caption2)
                .foregroundStyle(Color.mutedText)

            Text(macroBreakdownText(protein: totals.protein, carbs: totals.carbs, fat: totals.fat))
                .font(.caption2)
                .foregroundStyle(Color.mutedText)
                .lineLimit(dynamicTypeSize.isAccessibilitySize ? nil : 1)
                .minimumScaleFactor(0.75)

            actionLayout {
                Button {
                    cancelQueuedQuickMeal(dismiss: true)
                } label: {
                    Text("Cancel")
                        .font(.headline)
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .tint(Color.neonPink)

                Button {
                    beginSaveQueuedQuickMeal()
                } label: {
                    if isSaving {
                        ProgressView()
                            .frame(maxWidth: .infinity)
                    } else {
                        Text("Save")
                            .font(.headline)
                            .frame(maxWidth: .infinity)
                    }
                }
                .buttonStyle(.borderedProminent)
                .tint(canSaveQueuedQuickMeal ? Color.neonGreen : .gray)
                .disabled(!canSaveQueuedQuickMeal)
            }
        }
        .padding(12)
        .background(Color.panelBg.opacity(0.92))
        .overlay(
            RoundedRectangle(cornerRadius: 12)
                .stroke(Color.neonGreen.opacity(0.24), lineWidth: 1)
        )
        .shadow(color: .black.opacity(0.32), radius: 18, y: 8)
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }

    private var quickMealQueueRows: some View {
        VStack(spacing: 0) {
            ForEach(quickMealQueue) { item in
                quickMealQueueRow(item)

                if item.id != quickMealQueue.last?.id {
                    Divider()
                        .overlay(Color.white.opacity(0.08))
                }
            }
        }
    }

    private func quickMealQueueRow(_ item: QuickMealQueueItem) -> some View {
        let displayScale = queuedQuickItemDisplayScale(item)
        let rowLayout = dynamicTypeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 10))
            : AnyLayout(HStackLayout(spacing: 10))

        return rowLayout {
            VStack(alignment: .leading, spacing: 2) {
                Text(item.name)
                    .font(.subheadline)
                    .foregroundStyle(.primary)
                    .lineLimit(dynamicTypeSize.isAccessibilitySize ? nil : 1)

                Text("\(compactNumberText(item.quantity / displayScale)) \(item.unit)")
                    .font(.caption2)
                    .foregroundStyle(Color.mutedText)
                    .lineLimit(dynamicTypeSize.isAccessibilitySize ? nil : 1)
            }
            .layoutPriority(1)

            if !dynamicTypeSize.isAccessibilitySize { Spacer(minLength: 8) }

            VStack(alignment: dynamicTypeSize.isAccessibilitySize ? .leading : .trailing, spacing: 2) {
                Text("\(Int(item.calories / displayScale)) kcal")
                    .font(.subheadline)
                    .foregroundStyle(.white)

                Text(macroBreakdownText(
                    protein: item.protein / displayScale,
                    carbs: item.carbs / displayScale,
                    fat: item.fat / displayScale,
                    fiber: item.fiber.map { $0 / displayScale }
                ))
                    .font(.caption2)
                    .foregroundStyle(Color.mutedText)
                    .lineLimit(dynamicTypeSize.isAccessibilitySize ? nil : 1)
                    .minimumScaleFactor(0.75)
            }

            HStack(spacing: 10) {
                Button {
                    beginEditQueuedQuickItem(item)
                } label: {
                    Image(systemName: "pencil")
                        .font(.system(size: dynamicTypeSize.isAccessibilitySize ? 24 : 15))
                        .foregroundStyle(Color.neonYellow)
                        .frame(width: dynamicTypeSize.isAccessibilitySize ? 44 : 28, height: dynamicTypeSize.isAccessibilitySize ? 44 : 28)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Edit \(item.name)")

                Button(role: .destructive) {
                    deleteQueuedQuickItem(id: item.id)
                } label: {
                    Image(systemName: "trash")
                        .font(.system(size: dynamicTypeSize.isAccessibilitySize ? 24 : 15))
                        .foregroundStyle(Color.neonPink)
                        .frame(width: dynamicTypeSize.isAccessibilitySize ? 44 : 28, height: dynamicTypeSize.isAccessibilitySize ? 44 : 28)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Remove \(item.name) from meal queue")
            }
        }
        .padding(.vertical, 4)
    }

    private var parsedResultsView: some View {
        VStack(spacing: 12) {
            HStack(spacing: 10) {
                Button {
                    showBarcodeScanner = true
                } label: {
                    mediaButtonLabel("Barcode", systemImage: "barcode.viewfinder")
                }
                .buttonStyle(.bordered)
                .tint(Color.neonGreen)
                .disabled(!UIImagePickerController.isSourceTypeAvailable(.camera) || isLookingUpBarcode)

                Spacer(minLength: 0)
            }

            if isLookingUpBarcode {
                ProgressView("Looking up barcode...")
                    .font(.caption)
                    .foregroundStyle(Color.mutedText)
            }

            if parsedItems.count > 1 {
                VStack(alignment: .leading, spacing: 10) {
                    TextField("Meal name", text: Binding(
                        get: { parsedMealName ?? "" },
                        set: { parsedMealName = $0 }
                    ))
                    .textFieldStyle(.roundedBorder)

                    HStack(spacing: 12) {
                        editEntryField("Quantity", text: $parsedMealQuantity, keyboard: .decimalPad)
                        editEntryField("Unit", text: $parsedMealUnit, keyboard: .default)
                    }
                }
                .padding()
                .background(Color.panelBg)
                .cornerRadius(12)
            } else if let name = parsedMealName {
                Text(name)
                    .font(.headline)
                    .foregroundStyle(Color.neonGreen)
            }

            ForEach(Array(parsedItems.enumerated()), id: \.offset) { index, item in
                HStack {
                    VStack(alignment: .leading) {
                        Text(item.itemName).font(.subheadline)
                        Text("\(Int(item.quantity)) \(item.unit ?? "serving")")
                            .font(.caption).foregroundStyle(Color.mutedText)
                    }
                    Spacer()
                    VStack(alignment: .trailing) {
                        Text("\(Int(item.calories)) kcal").font(.subheadline)
                        Text(macroBreakdownText(protein: item.protein, carbs: item.carbs, fat: item.fat) + " | " + fiberLabel(item.fiber))
                            .font(.caption2).foregroundStyle(Color.mutedText)
                            .lineLimit(1)
                            .minimumScaleFactor(0.75)
                    }
                    Button {
                        beginEditParsedItem(at: index)
                    } label: {
                        Image(systemName: "pencil")
                            .foregroundStyle(Color.neonYellow)
                    }
                    .buttonStyle(.borderless)
                }
                .padding(.vertical, 2)
            }

            let parsedMealScale = parsedItems.count > 1 ? max(Double(parsedMealQuantity) ?? 1, 0.0001) : 1
            let totalCal = parsedItems.reduce(0) { $0 + $1.calories } * parsedMealScale
            let totalP = parsedItems.reduce(0) { $0 + $1.protein } * parsedMealScale
            let totalC = parsedItems.reduce(0) { $0 + $1.carbs } * parsedMealScale
            let totalF = parsedItems.reduce(0) { $0 + $1.fat } * parsedMealScale

            Divider()
            HStack {
                Text("Total").font(.subheadline.bold())
                Spacer()
                Text("\(Int(totalCal)) kcal | \(macroBreakdownText(protein: totalP, carbs: totalC, fat: totalF))")
                    .font(.caption)
                    .foregroundStyle(Color.neonGreen)
                    .lineLimit(1)
                    .minimumScaleFactor(0.75)
            }

            Text(fiberLabel(sumFiber(parsedItems.map(\.fiber)).map { $0 * parsedMealScale }))
                .font(.caption)
                .foregroundStyle(Color.neonGreen)

            Toggle("Save as Quick Add", isOn: $saveParsedAsQuickAdd)
                .font(.subheadline)
                .tint(Color.neonGreen)

            Button {
                Task { await saveParsedMeal() }
            } label: {
                if isSaving {
                    ProgressView().frame(maxWidth: .infinity)
                } else {
                    Text("Save").font(.headline).frame(maxWidth: .infinity)
                }
            }
            .buttonStyle(.borderedProminent)
            .tint(Color.neonGreen)
            .disabled(isSaving)
        }
    }

    // MARK: - Edit Parsed Item Sheet

    private func beginEditParsedItem(at index: Int) {
        guard parsedItems.indices.contains(index) else { return }
        let item = parsedItems[index]
        editingParsedIndex = index
        editParsedName = item.itemName
        editParsedQuantity = "\(item.quantity)"
        editParsedUnit = item.unit ?? "serving"
        editParsedCal = "\(Int(item.calories))"
        editParsedProtein = "\(Int(item.protein))"
        editParsedCarbs = "\(Int(item.carbs))"
        editParsedFat = "\(Int(item.fat))"
        editParsedFiber = item.fiber.map { String($0) } ?? ""
        origParsedQuantity = item.quantity
        origParsedCal = item.calories
        origParsedProtein = item.protein
        origParsedCarbs = item.carbs
        origParsedFat = item.fat
        origParsedFiber = item.fiber
        showEditParsedItem = true
    }

    private var editParsedItemSheet: some View {
        let canSave = canSaveParsedItem

        return NavigationStack {
            ScrollView {
                VStack(spacing: 16) {
                    editEntryField("Item Name", text: $editParsedName, keyboard: .default)

                    HStack(spacing: 12) {
                        VStack(alignment: .leading, spacing: 4) {
                            Text("Quantity")
                                .font(.caption)
                                .foregroundStyle(Color.mutedText)
                            TextField("Quantity", text: $editParsedQuantity)
                                .textFieldStyle(.roundedBorder)
                                .keyboardType(.decimalPad)
                                .onChange(of: editParsedQuantity) { _, newValue in
                                    scaleParsedMacros(newQuantityStr: newValue)
                                }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)

                        editEntryField("Unit", text: $editParsedUnit, keyboard: .default)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)

                    macroFieldGrid(
                        calories: $editParsedCal,
                        protein: $editParsedProtein,
                        carbs: $editParsedCarbs,
                        fat: $editParsedFat,
                        fiber: $editParsedFiber,
                        keyboard: .decimalPad
                    )

                    Button {
                        saveEditedParsedItem()
                    } label: {
                        Text("Save").font(.headline).frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(canSave ? Color.neonCyan : .gray)
                    .disabled(!canSave)
                }
                .padding()
            }
            .scrollDismissesKeyboard(.interactively)
            .background(Color.deepBg)
            .navigationTitle("Edit Parsed Item")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { showEditParsedItem = false; editingParsedIndex = nil }
                }
            }
        }
        .presentationDetents([.medium, .large])
        .presentationContentInteraction(.scrolls)
    }

    private var canSaveParsedItem: Bool {
        guard let index = editingParsedIndex, parsedItems.indices.contains(index) else { return false }
        let item = parsedItems[index]
        let name = editParsedName.trimmingCharacters(in: .whitespacesAndNewlines)
        let unit = normalizedUnit(editParsedUnit)

        guard !name.isEmpty,
              let quantity = Double(editParsedQuantity.trimmingCharacters(in: .whitespacesAndNewlines)), quantity > 0,
              let calories = Double(editParsedCal.trimmingCharacters(in: .whitespacesAndNewlines)), calories >= 0,
              let protein = Double(editParsedProtein.trimmingCharacters(in: .whitespacesAndNewlines)), protein >= 0,
              let carbs = Double(editParsedCarbs.trimmingCharacters(in: .whitespacesAndNewlines)), carbs >= 0,
              let fat = Double(editParsedFat.trimmingCharacters(in: .whitespacesAndNewlines)), fat >= 0 else {
            return false
        }

        let nameChanged = name != item.itemName.trimmingCharacters(in: .whitespacesAndNewlines)
        let quantityChanged = abs(quantity - item.quantity) > 0.001
        let unitChanged = unit != normalizedUnit(item.unit ?? "serving")
        let caloriesChanged = abs(calories - editableWholeNumberBaseline(for: item.calories)) > 0.001
        let proteinChanged = abs(protein - editableWholeNumberBaseline(for: item.protein)) > 0.001
        let carbsChanged = abs(carbs - editableWholeNumberBaseline(for: item.carbs)) > 0.001
        let fatChanged = abs(fat - editableWholeNumberBaseline(for: item.fat)) > 0.001
        guard validFiberText(editParsedFiber) else { return false }
        let fiberChanged = Double(editParsedFiber) != item.fiber

        return nameChanged || quantityChanged || unitChanged || caloriesChanged || proteinChanged || carbsChanged || fatChanged || fiberChanged
    }

    private func scaleParsedMacros(newQuantityStr: String) {
        guard let newQty = Double(newQuantityStr), origParsedQuantity > 0 else { return }
        let scale = newQty / origParsedQuantity
        editParsedCal = "\(Int(origParsedCal * scale))"
        editParsedProtein = "\(Int(origParsedProtein * scale))"
        editParsedCarbs = "\(Int(origParsedCarbs * scale))"
        editParsedFat = "\(Int(origParsedFat * scale))"
        editParsedFiber = origParsedFiber.map { String($0 * scale) } ?? ""
    }

    private func saveEditedParsedItem() {
        guard canSaveParsedItem else { return }
        guard let index = editingParsedIndex, parsedItems.indices.contains(index) else { return }
        parsedItems[index] = ParsedMealItem(
            itemName: editParsedName.trimmingCharacters(in: .whitespacesAndNewlines),
            quantity: Double(editParsedQuantity) ?? parsedItems[index].quantity,
            unit: editParsedUnit.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "serving" : editParsedUnit,
            calories: Double(editParsedCal) ?? parsedItems[index].calories,
            protein: Double(editParsedProtein) ?? parsedItems[index].protein,
            carbs: Double(editParsedCarbs) ?? parsedItems[index].carbs,
            fat: Double(editParsedFat) ?? parsedItems[index].fat,
            fiber: Double(editParsedFiber)
        )
        showEditParsedItem = false
        editingParsedIndex = nil
    }

    // MARK: - Edit Queued Quick Meal Item Sheet

    private func beginEditQueuedQuickItem(_ item: QuickMealQueueItem) {
        let displayScale = queuedQuickItemDisplayScale(item)
        editingQuickMealQueueItem = item
        editQueuedQuickName = item.name
        editQueuedQuickQuantity = "\(item.quantity / displayScale)"
        editQueuedQuickUnit = item.unit
        editQueuedQuickCal = "\(Int(item.calories / displayScale))"
        editQueuedQuickProtein = "\(Int(item.protein / displayScale))"
        editQueuedQuickCarbs = "\(Int(item.carbs / displayScale))"
        editQueuedQuickFat = "\(Int(item.fat / displayScale))"
        editQueuedQuickFiber = item.fiber.map { String($0 / displayScale) } ?? ""
        origQueuedQuickQuantity = item.quantity / displayScale
        origQueuedQuickCal = item.calories / displayScale
        origQueuedQuickProtein = item.protein / displayScale
        origQueuedQuickCarbs = item.carbs / displayScale
        origQueuedQuickFat = item.fat / displayScale
        origQueuedQuickFiber = item.fiber.map { $0 / displayScale }
    }

    private func editQuickMealQueueItemSheet(_ item: QuickMealQueueItem) -> some View {
        let canSave = canSaveQueuedQuickItem(item)

        return NavigationStack {
            ScrollView {
                VStack(spacing: 16) {
                    editEntryField("Item Name", text: $editQueuedQuickName, keyboard: .default)

                    HStack(spacing: 12) {
                        VStack(alignment: .leading, spacing: 4) {
                            Text("Quantity")
                                .font(.caption)
                                .foregroundStyle(Color.mutedText)
                            TextField("Quantity", text: $editQueuedQuickQuantity)
                                .textFieldStyle(.roundedBorder)
                                .keyboardType(.decimalPad)
                                .onChange(of: editQueuedQuickQuantity) { _, newValue in
                                    scaleQueuedQuickMacros(newQuantityStr: newValue)
                                }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)

                        editEntryField("Unit", text: $editQueuedQuickUnit, keyboard: .default)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)

                    macroFieldGrid(
                        calories: $editQueuedQuickCal,
                        protein: $editQueuedQuickProtein,
                        carbs: $editQueuedQuickCarbs,
                        fat: $editQueuedQuickFat,
                        fiber: $editQueuedQuickFiber,
                        keyboard: .decimalPad
                    )

                    HStack(spacing: 12) {
                        Button(role: .destructive) {
                            deleteQueuedQuickItem(id: item.id)
                        } label: {
                            Text("Delete").font(.headline).frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(.red)

                        Button {
                            saveQueuedQuickItem(item)
                        } label: {
                            Text("Save").font(.headline).frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(canSave ? Color.neonCyan : .gray)
                        .disabled(!canSave)
                    }
                }
                .padding()
            }
            .scrollDismissesKeyboard(.interactively)
            .background(Color.deepBg)
            .navigationTitle("Edit Queued Item")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { editingQuickMealQueueItem = nil }
                }
            }
        }
        .presentationDetents([.medium, .large])
        .presentationContentInteraction(.scrolls)
    }

    private func canSaveQueuedQuickItem(_ item: QuickMealQueueItem) -> Bool {
        guard quickMealQueue.contains(where: { $0.id == item.id }) else { return false }
        let displayScale = queuedQuickItemDisplayScale(item)
        let name = editQueuedQuickName.trimmingCharacters(in: .whitespacesAndNewlines)
        let unit = normalizedUnit(editQueuedQuickUnit)

        guard !name.isEmpty,
              let quantity = Double(editQueuedQuickQuantity.trimmingCharacters(in: .whitespacesAndNewlines)), quantity > 0,
              let calories = Double(editQueuedQuickCal.trimmingCharacters(in: .whitespacesAndNewlines)), calories >= 0,
              let protein = Double(editQueuedQuickProtein.trimmingCharacters(in: .whitespacesAndNewlines)), protein >= 0,
              let carbs = Double(editQueuedQuickCarbs.trimmingCharacters(in: .whitespacesAndNewlines)), carbs >= 0,
              let fat = Double(editQueuedQuickFat.trimmingCharacters(in: .whitespacesAndNewlines)), fat >= 0 else {
            return false
        }

        let nameChanged = name != item.name.trimmingCharacters(in: .whitespacesAndNewlines)
        let quantityChanged = abs(quantity - (item.quantity / displayScale)) > 0.001
        let unitChanged = unit != normalizedUnit(item.unit)
        let caloriesChanged = abs(calories - editableWholeNumberBaseline(for: item.calories / displayScale)) > 0.001
        let proteinChanged = abs(protein - editableWholeNumberBaseline(for: item.protein / displayScale)) > 0.001
        let carbsChanged = abs(carbs - editableWholeNumberBaseline(for: item.carbs / displayScale)) > 0.001
        let fatChanged = abs(fat - editableWholeNumberBaseline(for: item.fat / displayScale)) > 0.001
        guard validFiberText(editQueuedQuickFiber) else { return false }
        let fiberChanged = Double(editQueuedQuickFiber) != item.fiber.map { $0 / displayScale }

        return nameChanged || quantityChanged || unitChanged || caloriesChanged || proteinChanged || carbsChanged || fatChanged || fiberChanged
    }

    private func scaleQueuedQuickMacros(newQuantityStr: String) {
        guard let newQty = Double(newQuantityStr), origQueuedQuickQuantity > 0 else { return }
        let scale = newQty / origQueuedQuickQuantity
        editQueuedQuickCal = "\(Int(origQueuedQuickCal * scale))"
        editQueuedQuickProtein = "\(Int(origQueuedQuickProtein * scale))"
        editQueuedQuickCarbs = "\(Int(origQueuedQuickCarbs * scale))"
        editQueuedQuickFat = "\(Int(origQueuedQuickFat * scale))"
        editQueuedQuickFiber = origQueuedQuickFiber.map { String($0 * scale) } ?? ""
    }

    private func saveQueuedQuickItem(_ item: QuickMealQueueItem) {
        guard canSaveQueuedQuickItem(item) else { return }
        guard let index = quickMealQueue.firstIndex(where: { $0.id == item.id }) else { return }
        let displayScale = queuedQuickItemDisplayScale(item)

        quickMealQueue[index].name = editQueuedQuickName.trimmingCharacters(in: .whitespacesAndNewlines)
        quickMealQueue[index].quantity = (Double(editQueuedQuickQuantity) ?? (quickMealQueue[index].quantity / displayScale)) * displayScale
        quickMealQueue[index].unit = normalizedUnit(editQueuedQuickUnit)
        quickMealQueue[index].calories = (Double(editQueuedQuickCal) ?? (quickMealQueue[index].calories / displayScale)) * displayScale
        quickMealQueue[index].protein = (Double(editQueuedQuickProtein) ?? (quickMealQueue[index].protein / displayScale)) * displayScale
        quickMealQueue[index].carbs = (Double(editQueuedQuickCarbs) ?? (quickMealQueue[index].carbs / displayScale)) * displayScale
        quickMealQueue[index].fiber = Double(editQueuedQuickFiber).map { $0 * displayScale }
        quickMealQueue[index].fat = (Double(editQueuedQuickFat) ?? (quickMealQueue[index].fat / displayScale)) * displayScale
        editingQuickMealQueueItem = nil
    }

    // MARK: - Edit Quick Add Sheet

    private func beginEditQuickAdd(_ template: QuickAddTemplate) {
        editingQuickTemplate = template
        editQuickName = template.name
        editQuickQuantity = "\(template.quantity)"
        editQuickUnit = template.unit
        editQuickCal = "\(Int(template.calories))"
        editQuickProtein = "\(Int(template.protein))"
        editQuickCarbs = "\(Int(template.carbs))"
        editQuickFat = "\(Int(template.fat))"
        editQuickFiber = template.fiber.map { String($0) } ?? ""
    }

    private func editQuickAddSheet(_ template: QuickAddTemplate) -> some View {
        let canSave = canSaveQuickAdd(template)

        return NavigationStack {
            ScrollView {
                VStack(spacing: 16) {
                    editEntryField("Name", text: $editQuickName, keyboard: .default)

                    HStack(spacing: 12) {
                        editEntryField("Quantity", text: $editQuickQuantity, keyboard: .decimalPad)
                        editEntryField("Unit", text: $editQuickUnit, keyboard: .default)
                    }

                    macroFieldGrid(
                        calories: $editQuickCal,
                        protein: $editQuickProtein,
                        carbs: $editQuickCarbs,
                        fat: $editQuickFat,
                        fiber: $editQuickFiber,
                        keyboard: .decimalPad,
                        fiberEditable: template.components.isEmpty
                    )

                    if let savedItemId = template.savedItemId {
                        HStack(spacing: 12) {
                            Button(role: .destructive) {
                                Task { await deleteQuickAdd(id: savedItemId) }
                            } label: {
                                Text("Delete").font(.headline).frame(maxWidth: .infinity)
                            }
                            .buttonStyle(.borderedProminent)
                            .tint(.red)

                            Button {
                                Task { await saveQuickAdd(template) }
                            } label: {
                                if isSaving {
                                    ProgressView().frame(maxWidth: .infinity)
                                } else {
                                    Text("Save").font(.headline).frame(maxWidth: .infinity)
                                }
                            }
                            .buttonStyle(.borderedProminent)
                            .tint(canSave ? Color.neonCyan : .gray)
                            .disabled(!canSave)
                        }
                    } else {
                        Button {
                            Task { await saveQuickAdd(template) }
                        } label: {
                            if isSaving {
                                ProgressView().frame(maxWidth: .infinity)
                            } else {
                                Text("Save as Quick Add")
                                    .font(.headline)
                                    .frame(maxWidth: .infinity)
                            }
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(canSave ? Color.neonCyan : .gray)
                        .disabled(!canSave)
                    }
                }
                .padding()
            }
            .scrollDismissesKeyboard(.interactively)
            .background(Color.deepBg)
            .navigationTitle(template.isSaved ? "Edit Quick Add" : "Recent Item")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { editingQuickTemplate = nil }
                }
            }
        }
        .presentationDetents([.medium, .large])
        .presentationContentInteraction(.scrolls)
    }

    private func canSaveQuickAdd(_ template: QuickAddTemplate) -> Bool {
        guard !isSaving else { return false }
        let name = editQuickName.trimmingCharacters(in: .whitespacesAndNewlines)
        let unit = normalizedUnit(editQuickUnit)

        guard !name.isEmpty,
              let quantity = Double(editQuickQuantity.trimmingCharacters(in: .whitespacesAndNewlines)), quantity > 0,
              let calories = Double(editQuickCal.trimmingCharacters(in: .whitespacesAndNewlines)), calories >= 0,
              let protein = Double(editQuickProtein.trimmingCharacters(in: .whitespacesAndNewlines)), protein >= 0,
              let carbs = Double(editQuickCarbs.trimmingCharacters(in: .whitespacesAndNewlines)), carbs >= 0,
              let fat = Double(editQuickFat.trimmingCharacters(in: .whitespacesAndNewlines)), fat >= 0 else {
            return false
        }

        guard validFiberText(editQuickFiber) else { return false }
        guard template.isSaved else { return true }

        let nameChanged = name != template.name.trimmingCharacters(in: .whitespacesAndNewlines)
        let quantityChanged = abs(quantity - template.quantity) > 0.001
        let unitChanged = unit != normalizedUnit(template.unit)
        let caloriesChanged = abs(calories - editableWholeNumberBaseline(for: template.calories)) > 0.001
        let proteinChanged = abs(protein - editableWholeNumberBaseline(for: template.protein)) > 0.001
        let carbsChanged = abs(carbs - editableWholeNumberBaseline(for: template.carbs)) > 0.001
        let fatChanged = abs(fat - editableWholeNumberBaseline(for: template.fat)) > 0.001
        guard validFiberText(editQuickFiber) else { return false }
        let fiberChanged = Double(editQuickFiber) != template.fiber

        return nameChanged || quantityChanged || unitChanged || caloriesChanged || proteinChanged || carbsChanged || fatChanged || fiberChanged
    }

    // MARK: - Actions

    private func handleCoachAction(_ action: CoachAction) {
        switch action.type {
        case .openLogMeal, .openQuickAdd:
            showParsed = false
            mealText = ""
            consumedAt = Date()
            quickSearchText = action.type == .openQuickAdd ? (action.searchText ?? "") : ""
            quickMealName = ""
            quickMealQueue = []
            recentlyQueuedQuickTemplateId = nil
            clearMealImage()
            showAddSheet = true
            if !hasLoadedSavedItems {
                Task { await loadSavedItems(showErrors: false) }
            }
        case .logMealItem:
            guard let mealItem = action.mealItem else { return }
            consumedAt = Date()
            Task { await logCoachMealItem(mealItem) }
        case .editTargets:
            if let targets = dashboard?.targets {
                populateMacroTargetFields(from: targets)
                showEditTargets = true
            }
        case .openLogWorkout, .logWorkoutEntry, .openLogWeight, .openLogSleep:
            break
        }
    }

    private func logCoachMealItem(_ mealItem: CoachMealItemPayload) async {
        let timestamp = isoTimestamp
        let item: [String: Any] = [
            "itemName": mealItem.itemName,
            "quantity": mealItem.quantity,
            "unit": mealItem.unit,
            "calories": mealItem.calories,
            "protein": mealItem.protein,
            "carbs": mealItem.carbs,
            "fat": mealItem.fat,
            "consumedAt": timestamp
        ]

        do {
            try await api.saveMealEntries(
                items: [item],
                consumedAt: timestamp,
                source: "quick_add",
                sourceDetail: "Coach Tony P. habitual item"
            )
            await loadDashboard()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func loadDashboard() async {
        guard auth.user != nil else { return }
        let day = dateString
        if dashboardLoad.currentRequest?.scope != dashboardScope {
            dashboard = nil
            coachSuggestions = []
        }
        guard let request = dashboardLoad.begin(scope: dashboardScope) else { return }
        defer { dashboardLoad.finish(request) }
        async let entryRefresh: Void = loadDayEntries()
        do {
            let response = try await api.getDashboard(date: day)
            guard dashboardLoad.isCurrent(request, scope: dashboardScope), !Task.isCancelled else { return }
            dashboard = response
            rebuildQuickTemplates()
            await rebuildCoachSuggestions()
        } catch {
            guard dashboardLoad.isCurrent(request, scope: dashboardScope), !Task.isCancelled else { return }
            errorMessage = error.localizedDescription
        }
        await entryRefresh
    }

    private func loadDayEntries() async {
        guard auth.user != nil else { return }
        let day = dateString
        guard let request = dayEntriesLoad.begin(scope: dashboardScope) else { return }
        selectedDayEntries = []
        dayEntriesLoadedScope = nil
        dayEntriesError = nil
        defer { dayEntriesLoad.finish(request) }
        do {
            var entries: [Entry] = []
            var seenIDs = Set<Int>()
            var offset = 0
            while true {
                let response = try await api.getDashboard(date: day, limit: 100, offset: offset, entriesDay: day)
                guard dayEntriesLoad.isCurrent(request, scope: dashboardScope), !Task.isCancelled else { return }
                let returned = response.pagination?.returned ?? response.entries.count
                guard returned == response.entries.count, returned <= 100,
                      response.entries.allSatisfy({ $0.day == day }) else { throw URLError(.badServerResponse) }
                for entry in response.entries where seenIDs.insert(entry.id).inserted { entries.append(entry) }
                if returned < 100 { break }
                offset += returned
            }
            // Wait for every page so a meal spanning pages is never offered for editing as a partial group.
            selectedDayEntries = entries
            dayEntriesLoadedScope = request.scope
        } catch {
            guard dayEntriesLoad.isCurrent(request, scope: dashboardScope), !Task.isCancelled else { return }
            dayEntriesError = "Couldn’t load entries for this day. Try again."
        }
    }

    private func rebuildCoachSuggestions() async {
        let loadRequest = dashboardLoad.currentRequest
        let loadedScope = dashboardScope
        guard let dashboard else {
            coachSuggestions = []
            return
        }

        let selectedDate = selectedDate
        let savedItems = savedItems
        let suggestions = await CoachCandidateWorker.shared.macros(
            dashboard: dashboard,
            selectedDate: selectedDate,
            savedItems: savedItems
        )
        guard !Task.isCancelled, dashboardLoad.currentRequest == loadRequest, dashboardScope == loadedScope else { return }
        coachSuggestions = suggestions
    }

    private func loadTrend() async {
        guard auth.user != nil else { return }
        let period = trendPeriod
        guard let request = trendLoad.begin(scope: trendScope) else { return }
        trendLoadError = false
        defer { trendLoad.finish(request) }
        do {
            let response = try await api.getDailyTotals(scope: period)
            guard trendLoad.isCurrent(request, scope: trendScope), !Task.isCancelled else { return }
            trendData = response.dailyTotals
            trendTargets = response.targets
            trendLoadedScope = request.scope
        } catch {
            guard trendLoad.isCurrent(request, scope: trendScope), !Task.isCancelled else { return }
            trendLoadError = true
        }
    }

    private func loadSavedItems(showErrors: Bool = true) async {
        guard auth.user != nil, !isLoadingSavedItems else { return }
        let ownerScope = accountScope
        let loadID = UUID()
        savedItemsLoadID = loadID
        isLoadingSavedItems = true
        defer { if savedItemsLoadID == loadID { isLoadingSavedItems = false } }

        do {
            let response = try await api.getSavedItems()
            guard ownerScope == accountScope, savedItemsLoadID == loadID, !Task.isCancelled else { return }
            savedItems = response
            hasLoadedSavedItems = true
            rebuildQuickTemplates()
            await rebuildCoachSuggestions()
        } catch {
            guard ownerScope == accountScope, savedItemsLoadID == loadID, !Task.isCancelled else { return }
            if showErrors {
                errorMessage = error.localizedDescription
            }
        }
    }

    private func parseMeal() async {
        isParsing = true
        defer { isParsing = false }
        do {
            let response = try await api.parseMeal(
                text: mealText,
                consumedAt: isoTimestamp,
                imageDataUrls: mealImageAttachments.map(\.dataUrl)
            )
            parsedItems = response.items
            parsedMealName = response.mealName
            parsedMealQuantity = "\(response.mealQuantity ?? 1)"
            parsedMealUnit = response.mealUnit ?? "serving"
            parsedMealSource = mealImageAttachments.isEmpty ? "ai_text" : "ai_photo"
            saveParsedAsQuickAdd = false
            showParsed = true
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func parsedItemsAsConsumedTotals() -> [ParsedMealItem] {
        let scale = parsedItems.count > 1 ? max(Double(parsedMealQuantity) ?? 1, 0.0001) : 1
        guard abs(scale - 1) > 0.001 else { return parsedItems }
        return parsedItems.map { item in
            ParsedMealItem(
                itemName: item.itemName,
                quantity: item.quantity * scale,
                unit: item.unit,
                calories: item.calories * scale,
                protein: item.protein * scale,
                carbs: item.carbs * scale,
                fat: item.fat * scale,
                    fiber: item.fiber.map { $0 * scale }
            )
        }
    }

    private func appendParsedBarcodeItem(_ item: ParsedMealItem, productName: String) {
        let existingItems = parsedItemsAsConsumedTotals()
        parsedItems = existingItems + [item]
        let existingName = parsedMealName?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        if existingItems.isEmpty {
            parsedMealName = productName
            parsedMealUnit = "serving"
        } else {
            parsedMealName = (!existingName.isEmpty && existingName != productName) ? existingName : "Scanned Items"
            parsedMealUnit = "meal"
        }
        parsedMealQuantity = "1"
    }

    private func lookupBarcode(_ code: String) async {
        showBarcodeScanner = false
        isLookingUpBarcode = true
        defer { isLookingUpBarcode = false }

        do {
            let response = try await api.lookupBarcode(code)
            guard let item = response.item else {
                errorMessage = response.message ?? "Product was found, but nutrition data was incomplete."
                return
            }

            let hadExistingItems = !parsedItems.isEmpty
            appendParsedBarcodeItem(item, productName: response.productName ?? item.itemName)
            if !hadExistingItems {
                parsedMealSource = "barcode"
            }
            saveParsedAsQuickAdd = false
            showParsed = true
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func saveParsedMeal() async {
        isSaving = true
        defer { isSaving = false }
        do {
            let items: [[String: Any]] = parsedItems.map { item in
                var dict: [String: Any] = [
                    "itemName": item.itemName,
                    "quantity": item.quantity,
                    "calories": item.calories,
                    "protein": item.protein,
                    "carbs": item.carbs,
                    "fat": item.fat,
                "fiber": item.fiber as Any? ?? NSNull()
                ]
                if let unit = item.unit { dict["unit"] = unit }
                return dict
            }
            let shouldSaveQuickAdd = saveParsedAsQuickAdd
            let saveItems = shouldSaveQuickAdd ? parsedQuickAddPayload() : []
            try await api.saveMealEntries(
                items: items,
                consumedAt: isoTimestamp,
                mealName: parsedMealName,
                mealQuantity: Double(parsedMealQuantity),
                mealUnit: parsedMealUnit.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : parsedMealUnit,
                itemsAreMealUnit: parsedItems.count > 1,
                source: parsedMealSource,
                sourceDetail: parsedMealSource == "barcode" ? "Open Food Facts barcode lookup" : "Claude meal parse",
                saveItems: saveItems
            )
            showAddSheet = false
            mealText = ""
            clearMealImage()
            showParsed = false
            parsedItems = []
            parsedMealName = nil
            saveParsedAsQuickAdd = false
            await loadDashboard()
            if shouldSaveQuickAdd {
                await loadSavedItems()
            }
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private var canSaveQueuedQuickMeal: Bool {
        !isSaving && !quickMealQueue.isEmpty && quickMealQueue.allSatisfy { item in
            !item.name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                && item.quantity > 0
                && item.calories >= 0
                && item.protein >= 0
                && item.carbs >= 0
                && item.fat >= 0
        }
    }

    private func addQuickTemplateToQueue(_ template: QuickAddTemplate) {
        guard let portion = template.portion(multiplierText: quickMultiplier) else {
            errorMessage = "Enter a valid multiplier greater than 0."
            return
        }
        if !portion.components.isEmpty {
            guard quickMealQueue.count + template.components.count <= 50 else {
                errorMessage = "A meal can include at most 50 items."
                return
            }

            if quickMealQueue.isEmpty && quickMealName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                quickMealName = template.name
            }

            for (index, component) in portion.components.enumerated() {
                let sourceTemplateId = "\(template.id):component:\(index)"
                let componentScale = portion.quantity
                let addedQuantity = component.quantity
                let addedCalories = component.calories
                let addedProtein = component.protein
                let addedCarbs = component.carbs
                let addedFat = component.fat
                let addedFiber = component.fiber

                if let queueIndex = quickMealQueue.firstIndex(where: { $0.sourceTemplateId == sourceTemplateId }) {
                    quickMealQueue[queueIndex].quantity += addedQuantity
                    quickMealQueue[queueIndex].calories += addedCalories
                    quickMealQueue[queueIndex].protein += addedProtein
                    quickMealQueue[queueIndex].carbs += addedCarbs
                    quickMealQueue[queueIndex].fat += addedFat
                    quickMealQueue[queueIndex].fiber = sumFiber([quickMealQueue[queueIndex].fiber, addedFiber])
                    quickMealQueue[queueIndex].sourceMealQuantity = (quickMealQueue[queueIndex].sourceMealQuantity ?? 0) + componentScale
                    continue
                }

                quickMealQueue.append(QuickMealQueueItem(
                    id: UUID(),
                    sourceTemplateId: sourceTemplateId,
                    sourceMealTemplateId: template.id,
                    sourceMealQuantity: componentScale,
                    sourceMealUnit: template.unit,
                    name: component.itemName,
                    quantity: addedQuantity,
                    unit: component.unit ?? "serving",
                    calories: addedCalories,
                    protein: addedProtein,
                    carbs: addedCarbs,
                    fat: addedFat,
                    fiber: addedFiber
                ))
            }

            showQuickTemplateQueuedFeedback(template.id)
            return
        }

        let addedQuantity = portion.quantity
        let addedCalories = portion.calories
        let addedProtein = portion.protein
        let addedCarbs = portion.carbs
        let addedFat = portion.fat
        let addedFiber = portion.fiber

        if let index = quickMealQueue.firstIndex(where: { $0.sourceTemplateId == template.id }) {
            quickMealQueue[index].quantity += addedQuantity
            quickMealQueue[index].calories += addedCalories
            quickMealQueue[index].protein += addedProtein
            quickMealQueue[index].carbs += addedCarbs
            quickMealQueue[index].fat += addedFat
                    quickMealQueue[index].fiber = sumFiber([quickMealQueue[index].fiber, addedFiber])
            showQuickTemplateQueuedFeedback(template.id)
            return
        }

        guard quickMealQueue.count < 50 else {
            errorMessage = "A meal can include at most 50 items."
            return
        }

        quickMealQueue.append(QuickMealQueueItem(
            id: UUID(),
            sourceTemplateId: template.id,
            sourceMealTemplateId: nil,
            sourceMealQuantity: nil,
            sourceMealUnit: nil,
            name: template.name,
            quantity: addedQuantity,
            unit: template.unit,
            calories: addedCalories,
            protein: addedProtein,
            carbs: addedCarbs,
            fat: addedFat,
                    fiber: addedFiber
        ))
        showQuickTemplateQueuedFeedback(template.id)
    }

    private func cancelQueuedQuickMeal(dismiss: Bool = false) {
        quickMealQueue = []
        quickMealName = ""
        recentlyQueuedQuickTemplateId = nil
        showQuickMealNamePrompt = false
        editingQuickMealQueueItem = nil
        if dismiss {
            showAddSheet = false
        }
    }

    private func deleteQueuedQuickItem(id: UUID) {
        quickMealQueue.removeAll { $0.id == id }
        if editingQuickMealQueueItem?.id == id {
            editingQuickMealQueueItem = nil
        }
        if quickMealQueue.isEmpty {
            quickMealName = ""
            recentlyQueuedQuickTemplateId = nil
            showQuickMealNamePrompt = false
        }
    }

    private func showQuickTemplateQueuedFeedback(_ templateId: String) {
        let token = UUID()
        quickQueuedFeedbackToken = token
        recentlyQueuedQuickTemplateId = nil
        DispatchQueue.main.async {
            withAnimation(.spring(response: 0.22, dampingFraction: 0.58)) {
                recentlyQueuedQuickTemplateId = templateId
            }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.85) {
            if recentlyQueuedQuickTemplateId == templateId && quickQueuedFeedbackToken == token {
                withAnimation(.easeOut(duration: 0.16)) {
                    recentlyQueuedQuickTemplateId = nil
                }
            }
        }
    }

    private func queuedMealUnitContext() -> (quantity: Double, unit: String)? {
        guard quickMealQueue.count > 1,
              let first = quickMealQueue.first,
              let sourceMealTemplateId = first.sourceMealTemplateId,
              let quantity = first.sourceMealQuantity,
              quantity > 0 else {
            return nil
        }

        let isSingleSavedMeal = quickMealQueue.allSatisfy { item in
            item.sourceMealTemplateId == sourceMealTemplateId
                && abs((item.sourceMealQuantity ?? 0) - quantity) <= 0.001
                && item.sourceMealUnit == first.sourceMealUnit
        }
        guard isSingleSavedMeal else { return nil }
        return (quantity, first.sourceMealUnit ?? "serving")
    }

    private func queuedQuickItemDisplayScale(_ item: QuickMealQueueItem) -> Double {
        queuedMealUnitContext() == nil ? 1 : max(item.sourceMealQuantity ?? 1, 0.0001)
    }

    private func queuedQuickMealPayload(mealUnitQuantity: Double? = nil) -> [[String: Any]] {
        let divisor = max(mealUnitQuantity ?? 1, 0.0001)
        return quickMealQueue.map { item in
            [
                "itemName": item.name.trimmingCharacters(in: .whitespacesAndNewlines),
                "quantity": item.quantity / divisor,
                "unit": item.unit,
                "calories": item.calories / divisor,
                "protein": item.protein / divisor,
                "carbs": item.carbs / divisor,
                "fat": item.fat / divisor,
                "fiber": item.fiber.map { $0 / divisor } as Any? ?? NSNull(),
                "source": "quick_add",
                "sourceDetail": "iOS quick add queue"
            ]
        }
    }

    private func beginSaveQueuedQuickMeal() {
        guard canSaveQueuedQuickMeal else { return }

        if quickMealQueue.count > 1 {
            showQuickMealNamePrompt = true
            return
        }

        Task { await saveQueuedQuickMeal(mealName: nil) }
    }

    private func queuedQuickMealName(_ requestedName: String?) -> String? {
        guard quickMealQueue.count > 1 else { return nil }
        let name = requestedName?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return name.isEmpty ? nil : name
    }

    private func saveQueuedQuickMeal(mealName requestedMealName: String?) async {
        guard canSaveQueuedQuickMeal else { return }
        isSaving = true
        defer { isSaving = false }

        do {
            let mealUnitContext = queuedMealUnitContext()
            let items = queuedQuickMealPayload(mealUnitQuantity: mealUnitContext?.quantity)
            let mealName = queuedQuickMealName(requestedMealName)
            try await api.saveMealEntries(
                items: items,
                consumedAt: isoTimestamp,
                mealName: mealName,
                mealQuantity: items.count > 1 ? (mealUnitContext?.quantity ?? 1.0) : nil,
                mealUnit: items.count > 1 ? (mealUnitContext?.unit ?? "meal") : nil,
                itemsAreMealUnit: mealUnitContext != nil
            )
            quickMealQueue = []
            quickMealName = ""
            showQuickMealNamePrompt = false
            showAddSheet = false
            await loadDashboard()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func saveEditedEntry() async {
        guard let entry = editingEntry, !isSaving else { return }
        editSaveError = nil
        let name = editItemName.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty else {
            editSaveError = "Enter an item name."
            return
        }
        guard let quantity = Double(editQuantity.trimmingCharacters(in: .whitespacesAndNewlines)), quantity.isFinite, quantity > 0 else {
            editSaveError = "Enter a quantity greater than 0."
            return
        }
        guard let calories = Double(editEntryCal.trimmingCharacters(in: .whitespacesAndNewlines)), calories.isFinite, calories >= 0,
              let protein = Double(editEntryProtein.trimmingCharacters(in: .whitespacesAndNewlines)), protein.isFinite, protein >= 0,
              let carbs = Double(editEntryCarbs.trimmingCharacters(in: .whitespacesAndNewlines)), carbs.isFinite, carbs >= 0,
              let fat = Double(editEntryFat.trimmingCharacters(in: .whitespacesAndNewlines)), fat.isFinite, fat >= 0 else {
            editSaveError = "Enter calories and macros of 0 or more."
            return
        }
        guard validFiberText(editEntryFiber) else { editSaveError = "Enter fiber of 0–5000 g, or leave blank for unknown."; return }
        isSaving = true
        defer { isSaving = false }
        do {
            try await api.updateEntry(
                id: entry.id,
                itemName: name,
                quantity: quantity,
                unit: editUnit,
                calories: calories,
                protein: protein,
                carbs: carbs,
                fat: fat,
                fiber: Double(editEntryFiber),
                consumedAt: isoString(from: editEntryDate)
            )
            if saveEditedEntryAsQuickAdd {
                _ = try await api.addSavedItem(
                    name: name,
                    quantity: quantity,
                    unit: editUnit,
                    calories: calories,
                    protein: protein,
                    carbs: carbs,
                    fat: fat,
                    fiber: Double(editEntryFiber)
                )
                await loadSavedItems()
            }
            editingEntry = nil
            await loadDashboard()
        } catch {
            editSaveError = error.localizedDescription
        }
    }

    private func saveEditedMeal(_ meal: EditingMealContext) async {
        guard !isSaving else { return }
        editSaveError = nil
        let name = editMealName.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty else {
            editSaveError = "Enter a meal name."
            return
        }
        guard let newQty = Double(editMealQuantity.trimmingCharacters(in: .whitespacesAndNewlines)), newQty.isFinite, newQty > 0 else {
            editSaveError = "Enter a quantity greater than 0."
            return
        }
        isSaving = true
        defer { isSaving = false }
        do {
            if saveEditedMealAsQuickAdd {
                let sourceMealQuantity = max(meal.originalQuantity, 0.0001)
                let components = meal.items.map { item in
                    ParsedMealItem(
                        itemName: item.itemName,
                        quantity: item.quantity / sourceMealQuantity,
                        unit: item.unit,
                        calories: item.calories / sourceMealQuantity,
                        protein: item.protein / sourceMealQuantity,
                        carbs: item.carbs / sourceMealQuantity,
                        fat: item.fat / sourceMealQuantity,
                    fiber: item.fiber.map { $0 / sourceMealQuantity }
                    )
                }
                let totals = components.reduce((calories: 0.0, protein: 0.0, carbs: 0.0, fat: 0.0)) { acc, item in
                    (
                        calories: acc.calories + item.calories,
                        protein: acc.protein + item.protein,
                        carbs: acc.carbs + item.carbs,
                        fat: acc.fat + item.fat
                    )
                }
                _ = try await api.addSavedItem(
                    name: name,
                    quantity: newQty,
                    unit: editMealUnit,
                    calories: (totals.calories * newQty).rounded(toPlaces: 2),
                    protein: (totals.protein * newQty).rounded(toPlaces: 2),
                    carbs: (totals.carbs * newQty).rounded(toPlaces: 2),
                    fat: (totals.fat * newQty).rounded(toPlaces: 2),
                    fiber: sumFiber(components.map(\.fiber)).map { $0 * newQty },
                    components: components.map(savedComponentPayload)
                )
                await loadSavedItems()
            }
            try await api.scaleMealGroup(
                mealGroup: meal.mealGroup,
                quantity: newQty,
                unit: editMealUnit,
                name: name,
                consumedAt: meal.first.map { isSameDisplayedMinute(editMealDate, parseISO($0.consumedAt)) } == true
                    ? nil : isoString(from: editMealDate)
            )
            editingMeal = nil
            await loadDashboard()
        } catch {
            editSaveError = error.localizedDescription
        }
    }

    private func deleteEditedMeal(_ meal: EditingMealContext) async {
        let ids = meal.items.map(\.id)
        guard !ids.isEmpty, !isSaving, !isApplyingMealSelectionAction else { return }
        isSaving = true
        defer { isSaving = false }
        do {
            for id in ids {
                try await api.deleteEntry(id: id)
            }
            editingMeal = nil
            await loadDashboard()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func copyEditedEntryToToday(targetDate: Date = AppClock.now) async {
        guard !isSaving, !isApplyingMealSelectionAction, let entry = editingEntry, canCopyToToday(entry) else { return }
        editSaveError = nil
        isSaving = true
        defer { isSaving = false }
        do {
            _ = try await api.copyEntriesToDay(entryId: entry.id, targetDay: copyDay(targetDate, after: entry), timeZone: accountTimeZone.identifier)
            editingEntry = nil
            await loadDashboard()
        } catch {
            editSaveError = error.localizedDescription
        }
    }

    private func copyEditedMealToToday(_ meal: EditingMealContext, targetDate: Date = AppClock.now) async {
        guard !isSaving, !isApplyingMealSelectionAction, let first = meal.first, canCopyToToday(first) else { return }
        editSaveError = nil
        isSaving = true
        defer { isSaving = false }
        do {
            _ = try await api.copyEntriesToDay(mealGroup: meal.mealGroup, targetDay: copyDay(targetDate, after: first), timeZone: accountTimeZone.identifier)
            editingMeal = nil
            await loadDashboard()
        } catch {
            editSaveError = error.localizedDescription
        }
    }

    private func saveQuickAdd(_ template: QuickAddTemplate) async {
        guard canSaveQuickAdd(template) else { return }
        isSaving = true
        defer { isSaving = false }
        do {
            let name = editQuickName.trimmingCharacters(in: .whitespacesAndNewlines)
            let quantity = Double(editQuickQuantity) ?? template.quantity
            let unit = editQuickUnit.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "serving" : editQuickUnit
            let calories = Double(editQuickCal) ?? template.calories
            let protein = Double(editQuickProtein) ?? template.protein
            let carbs = Double(editQuickCarbs) ?? template.carbs
            let fat = Double(editQuickFat) ?? template.fat

            if let savedItemId = template.savedItemId {
                try await api.updateSavedItem(
                    id: savedItemId,
                    name: name,
                    quantity: quantity,
                    unit: unit,
                    calories: calories,
                    protein: protein,
                    carbs: carbs,
                    fat: fat,
                    fiber: Double(editQuickFiber),
                    components: template.components.isEmpty ? nil : savedComponentPayloads(template.components)
                )
            } else {
                _ = try await api.addSavedItem(
                    name: name,
                    quantity: quantity,
                    unit: unit,
                    calories: calories,
                    protein: protein,
                    carbs: carbs,
                    fat: fat,
                    fiber: Double(editQuickFiber),
                    components: savedComponentPayloads(template.components)
                )
            }

            editingQuickTemplate = nil
            await loadSavedItems()
            await loadDashboard()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func deleteQuickAdd(id: Int) async {
        do {
            try await api.deleteSavedItem(id: id)
            editingQuickTemplate = nil
            await loadSavedItems()
            await loadDashboard()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func performMealSelectionAction(_ operation: () async throws -> Void) async {
        guard !isApplyingMealSelectionAction, !isSaving else { return }
        isApplyingMealSelectionAction = true
        isDragging = false
        defer { isApplyingMealSelectionAction = false }

        do {
            try await operation()
            clearMealSelection()
            await loadDashboard()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func clearPendingCombineMeal() {
        pendingCombineEntryIds = []
        combineMealName = ""
        showCombineMealNamePrompt = false
    }

    private func combineSelectedEntries(in entries: [Entry]) async {
        let ids = selectedEntries(in: entries)
            .filter { $0.mealGroup == nil }
            .map(\.id)
        guard ids.count >= 2 else { return }

        pendingCombineEntryIds = ids
        combineMealName = "Meal"
        showCombineMealNamePrompt = true
    }

    private func combinePendingSelectedEntries() async {
        let ids = pendingCombineEntryIds
        let mealName = combineMealName.trimmingCharacters(in: .whitespacesAndNewlines)
        guard ids.count >= 2, !mealName.isEmpty else { return }

        showCombineMealNamePrompt = false
        await performMealSelectionAction {
            try await api.combineEntries(entryIds: ids, mealName: mealName)
        }
        pendingCombineEntryIds = []
        combineMealName = ""
    }

    private func removeSelectedEntriesFromMeal(in entries: [Entry]) async {
        let selected = selectedEntries(in: entries)
        let groups = Set(selected.compactMap(\.mealGroup))
        guard !selected.isEmpty, groups.count == 1, selected.count == selectedEntryIds.count else { return }

        await performMealSelectionAction {
            for entry in selected {
                try await api.removeFromGroup(entryId: entry.id)
            }
        }
    }

    private func deleteSelectedMeals(in entries: [Entry]) async {
        let selectedMealIds = Set(selectedMealEntries(in: entries).map(\.id))
        let ids = entries.compactMap { entry -> Int? in
            if selectedEntryIds.contains(entry.id) {
                return entry.id
            }
            if selectedMealIds.contains(entry.id) {
                return entry.id
            }
            return nil
        }
        guard !ids.isEmpty else { return }

        await performMealSelectionAction {
            for id in ids {
                try await api.deleteEntry(id: id)
            }
        }
    }

    @discardableResult
    private func deleteEntry(_ id: Int) async -> Bool {
        guard !isSaving, !isApplyingMealSelectionAction else { return false }
        isSaving = true
        defer { isSaving = false }
        isDragging = false
        do {
            try await api.deleteEntry(id: id)
            await loadDashboard()
            return true
        } catch {
            errorMessage = error.localizedDescription
            return false
        }
    }

    private func combineEntries(ids: [Int]) async {
        isDragging = false
        do {
            try await api.combineEntries(entryIds: ids, mealName: "Meal")
            await loadDashboard()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func addToMealGroup(entryId: Int, existingItems: [Entry]) async {
        isDragging = false
        guard let mealGroup = existingItems.first?.mealGroup else { return }
        // To add to an existing meal: split the meal, combine all IDs together
        let allIds = existingItems.map(\.id) + [entryId]
        let mealName = existingItems.first?.mealName ?? "Meal"
        do {
            // First split the existing meal
            try await api.scaleMealGroup(mealGroup: mealGroup, quantity: existingItems.first?.mealQuantity ?? 1)
            // Actually we need to: split then recombine with the new entry
            // Simpler: remove all from group, then combine all together
            // But the API doesn't support adding to a group directly
            // Split first, then combine all
            for item in existingItems {
                try await api.removeFromGroup(entryId: item.id)
            }
            try await api.combineEntries(entryIds: allIds, mealName: mealName)
            await loadDashboard()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func removeFromGroup(entryId: Int) async {
        do {
            try await api.removeFromGroup(entryId: entryId)
            await loadDashboard()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func splitMeal(mealGroup: String) async {
        do {
            try await api.splitMealGroup(mealGroup: mealGroup)
            await loadDashboard()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func saveTargets() async {
        guard canSaveMacroTargets else { return }
        isSavingTargets = true
        defer { isSavingTargets = false }
        do {
            if let cal = Double(editCalories) { try await api.setMacroTarget(macro: "calories", target: cal) }
            if let prot = Double(editProtein) { try await api.setMacroTarget(macro: "protein", target: prot) }
            if let carbs = Double(editCarbs) { try await api.setMacroTarget(macro: "carbs", target: carbs) }
            if let fat = Double(editFat) { try await api.setMacroTarget(macro: "fat", target: fat) }
            try await api.setMacroTarget(macro: "fiber", target: Double(editFiber) ?? 0)
            showEditTargets = false
            await loadDashboard()
            await loadTrend()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func clearTargets() async {
        guard hasMacroTargets, !isSavingTargets else { return }
        isSavingTargets = true
        defer { isSavingTargets = false }

        do {
            for macro in ["calories", "protein", "carbs", "fat", "fiber"] {
                try await api.setMacroTarget(macro: macro, target: 0)
            }
            editCalories = ""
            editProtein = ""
            editCarbs = ""
            editFat = ""
            editFiber = ""
            showEditTargets = false
            await loadDashboard()
            await loadTrend()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    // MARK: - Helpers

    private func parsedQuickAddPayload() -> [[String: Any]] {
        guard !parsedItems.isEmpty else { return [] }

        if parsedItems.count == 1, let item = parsedItems.first {
            let quantity = max(item.quantity, 0.0001)
            return [[
                "name": item.itemName,
                "quantity": 1,
                "unit": item.unit ?? "serving",
                "calories": (item.calories / quantity).rounded(toPlaces: 2),
                "protein": (item.protein / quantity).rounded(toPlaces: 2),
                "carbs": (item.carbs / quantity).rounded(toPlaces: 2),
                "fat": (item.fat / quantity).rounded(toPlaces: 2),
                "fiber": item.fiber.map { $0 / quantity } as Any? ?? NSNull()
            ]]
        }

        let totals = parsedItems.reduce((calories: 0.0, protein: 0.0, carbs: 0.0, fat: 0.0)) { acc, item in
            (
                calories: acc.calories + item.calories,
                protein: acc.protein + item.protein,
                carbs: acc.carbs + item.carbs,
                fat: acc.fat + item.fat
            )
        }
        let mealQuantity = max(Double(parsedMealQuantity) ?? 1, 0.0001)
        let components = parsedItems.map(savedComponentPayload)
        return [[
            "name": (parsedMealName?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty == false ? parsedMealName! : "Meal"),
            "quantity": mealQuantity,
            "unit": parsedMealUnit.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "serving" : parsedMealUnit,
            "calories": (totals.calories * mealQuantity).rounded(toPlaces: 2),
            "protein": (totals.protein * mealQuantity).rounded(toPlaces: 2),
            "carbs": (totals.carbs * mealQuantity).rounded(toPlaces: 2),
            "fat": (totals.fat * mealQuantity).rounded(toPlaces: 2),
            "fiber": sumFiber(parsedItems.map(\.fiber)).map { $0 * mealQuantity } as Any? ?? NSNull(),
            "components": components
        ]]
    }

    private func savedComponentPayload(_ item: ParsedMealItem) -> [String: Any] {
        [
            "itemName": item.itemName,
            "quantity": item.quantity,
            "unit": item.unit ?? "serving",
            "calories": item.calories.rounded(toPlaces: 2),
            "protein": item.protein.rounded(toPlaces: 2),
            "carbs": item.carbs.rounded(toPlaces: 2),
            "fat": item.fat.rounded(toPlaces: 2),
            "fiber": item.fiber as Any? ?? NSNull()
        ]
    }

    private func savedComponentPayload(_ component: SavedItemComponent) -> [String: Any] {
        [
            "itemName": component.itemName,
            "quantity": component.quantity,
            "unit": component.unit ?? "serving",
            "calories": component.calories,
            "protein": component.protein,
            "carbs": component.carbs,
            "fat": component.fat,
                "fiber": component.fiber as Any? ?? NSNull()
        ]
    }

    private func savedComponentPayloads(_ components: [SavedItemComponent]) -> [[String: Any]] {
        components.map(savedComponentPayload)
    }

    private func isoString(from date: Date) -> String {
        let f = ISO8601DateFormatter()
        f.timeZone = TimeZone(identifier: "America/New_York")
        return f.string(from: date)
    }

    private func trendXAxisLabelIndices(count: Int) -> [Int] {
        guard count > 0 else { return [] }
        let desired = count <= 7 ? count : 4
        guard count > desired else { return Array(0..<count) }

        return (0..<desired).reduce(into: [Int]()) { indices, labelIndex in
            let index = Int((Double(labelIndex) * Double(count - 1) / Double(desired - 1)).rounded())
            if indices.last != index {
                indices.append(index)
            }
        }
    }

    private func trendXAxisLabelAlignment(position: Int, count: Int) -> Alignment {
        if position == 0 {
            return .leading
        }
        if position == count - 1 {
            return .trailing
        }
        return .center
    }

    private func trendDateLabel(_ day: String) -> String {
        let inputFormatter = DateFormatter()
        inputFormatter.dateFormat = "yyyy-MM-dd"

        guard let date = inputFormatter.date(from: day) else {
            return String(day.prefix(5))
        }

        let outputFormatter = DateFormatter()
        outputFormatter.setLocalizedDateFormatFromTemplate("M/d")
        return outputFormatter.string(from: date)
    }

    private func parseISO(_ iso: String) -> Date {
        EntryTimestamp.date(from: iso)
    }

    private func isSameDisplayedMinute(_ lhs: Date, _ rhs: Date) -> Bool {
        Calendar.current.compare(lhs, to: rhs, toGranularity: .minute) == .orderedSame
    }

    private func loadSelectedPhotos(_ items: [PhotosPickerItem]) async {
        guard !items.isEmpty else { return }
        isLoadingImage = true
        defer {
            isLoadingImage = false
            selectedPhotoItems = []
        }

        do {
            for item in items {
                guard mealImageAttachments.count < maxMealImageAttachments else {
                    errorMessage = "A meal parse can include at most \(maxMealImageAttachments) photos or screenshots."
                    break
                }
                guard let data = try await item.loadTransferable(type: Data.self) else {
                    throw APIError.serverError("Unable to read selected image.")
                }
                let mimeType = item.supportedContentTypes.first?.preferredMIMEType ?? inferredImageMimeType(from: data)
                addMealImageAttachment(
                    imageDataUrl: "data:\(mimeType);base64,\(data.base64EncodedString())",
                    previewImage: UIImage(data: data),
                    label: "photo"
                )
            }
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func addMealImageAttachment(imageDataUrl: String, previewImage: UIImage?, label: String) {
        guard mealImageAttachments.count < maxMealImageAttachments else {
            errorMessage = "A meal parse can include at most \(maxMealImageAttachments) photos or screenshots."
            return
        }
        mealImageAttachments.append(MealImageAttachment(
            dataUrl: imageDataUrl,
            previewImage: previewImage,
            label: label
        ))
    }

    private func removeMealImageAttachment(id: UUID) {
        mealImageAttachments.removeAll { $0.id == id }
    }

    private func clearMealImage() {
        selectedPhotoItems = []
        mealImageAttachments = []
    }

    private func inferredImageMimeType(from data: Data) -> String {
        let bytes = [UInt8](data.prefix(12))
        if bytes.starts(with: [0xFF, 0xD8, 0xFF]) { return "image/jpeg" }
        if bytes.starts(with: [0x89, 0x50, 0x4E, 0x47]) { return "image/png" }
        if bytes.starts(with: [0x47, 0x49, 0x46]) { return "image/gif" }
        if bytes.count >= 12,
           String(bytes: bytes[8..<12], encoding: .ascii) == "WEBP" {
            return "image/webp"
        }
        if bytes.count >= 12 {
            let brand = String(bytes: bytes[4..<12], encoding: .ascii) ?? ""
            if brand.contains("ftypheic") || brand.contains("ftypheif") || brand.contains("ftypmif1") {
                return "image/heic"
            }
        }
        return "image/jpeg"
    }

    private func valueForMacro(_ totals: DailyTotals, macro: String) -> Double {
        switch macro {
        case "calories": return totals.calories
        case "protein": return totals.protein
        case "carbs": return totals.carbs
        case "fat": return totals.fat
        case "fiber": return totals.fiber ?? 0
        default: return totals.calories
        }
    }

    private func targetForMacro(_ macro: String) -> Double {
        guard let targets = trendTargets else { return 0 }
        switch macro {
        case "calories": return targets.calories
        case "protein": return targets.protein
        case "carbs": return targets.carbs
        case "fat": return targets.fat
        case "fiber": return targets.fiber ?? 0
        default: return targets.calories
        }
    }

    private func macroColor(_ macro: String) -> Color {
        switch macro {
        case "calories": return .neonYellow
        case "protein": return .neonGreen
        case "carbs": return .neonCyan
        case "fat": return .neonPink
        default: return .neonCyan
        }
    }
}

private extension Double {
    func rounded(toPlaces places: Int) -> Double {
        let divisor = pow(10.0, Double(places))
        return (self * divisor).rounded() / divisor
    }
}

private struct NutritionDayReviewSheet: View {
    let review: NutritionDayReview
    let timeZone: TimeZone
    let onSelect: (NutritionDayReview.Day) -> Void
    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @State private var filter: NutritionDayReviewFilter = .needsReview

    private var visibleDays: [NutritionDayReview.Day] { review.days(matching: filter) }

    private func dateLabel(_ date: Date) -> String {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = .current
        formatter.timeZone = timeZone
        formatter.dateStyle = .full
        return formatter.string(from: date)
    }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    if dynamicTypeSize.isAccessibilitySize {
                        filterPicker.pickerStyle(.menu)
                    } else {
                        filterPicker.pickerStyle(.segmented)
                    }
                    Text("\(visibleDays.count) of \(review.days.count) days · newest first")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .accessibilityIdentifier("nutrition-review-count")
                    Text("Open a day to review its entries. Only explicitly complete days contribute to nutrition trends.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }

                Section {
                    if visibleDays.isEmpty {
                        Text(filter == .complete ? "No completed days in this period." : "Every day in this period is marked complete.")
                            .foregroundStyle(.secondary)
                            .accessibilityIdentifier("nutrition-review-empty")
                    }
                    ForEach(visibleDays) { day in
                        Button { onSelect(day) } label: {
                            HStack(alignment: .center, spacing: 12) {
                                VStack(alignment: .leading, spacing: 4) {
                                    Text(dateLabel(day.date))
                                        .font(.body.weight(.medium))
                                        .foregroundStyle(.primary)
                                        .fixedSize(horizontal: false, vertical: true)
                                    Text(day.statusLabel)
                                        .font(.subheadline)
                                        .foregroundStyle(.secondary)
                                }
                                Spacer(minLength: 0)
                                Image(systemName: "chevron.right")
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(.secondary)
                                    .accessibilityHidden(true)
                            }
                            .frame(minHeight: 44)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("\(dateLabel(day.date)), \(day.statusLabel)")
                        .accessibilityHint("Open this day’s nutrition log")
                        .accessibilityIdentifier("nutrition-review-day-\(day.day)")
                    }
                }
            }
            .navigationTitle("Review days")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Done") { dismiss() }
                }
            }
        }
    }

    private var filterPicker: some View {
        Picker("Show days", selection: $filter) {
            ForEach(NutritionDayReviewFilter.allCases) { option in
                Text(option.rawValue).tag(option)
            }
        }
        .accessibilityIdentifier("nutrition-review-filter")
    }
}

private struct CameraPicker: UIViewControllerRepresentable {
    var onImage: (UIImage, String) -> Void
    var onError: (String) -> Void
    @Environment(\.dismiss) private var dismiss

    func makeUIViewController(context: Context) -> UIImagePickerController {
        let picker = UIImagePickerController()
        picker.sourceType = .camera
        picker.cameraCaptureMode = .photo
        picker.delegate = context.coordinator
        return picker
    }

    func updateUIViewController(_ uiViewController: UIImagePickerController, context: Context) {}

    func makeCoordinator() -> Coordinator {
        Coordinator(parent: self)
    }

    final class Coordinator: NSObject, UINavigationControllerDelegate, UIImagePickerControllerDelegate {
        private let parent: CameraPicker

        init(parent: CameraPicker) {
            self.parent = parent
        }

        func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
            parent.dismiss()
        }

        func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
            defer { parent.dismiss() }
            guard let pickedImage = info[.originalImage] as? UIImage else {
                parent.onError("Unable to capture photo.")
                return
            }
            guard let data = pickedImage.jpegData(compressionQuality: 0.82) else {
                parent.onError("Unable to prepare captured photo.")
                return
            }
            parent.onImage(pickedImage, "data:image/jpeg;base64,\(data.base64EncodedString())")
        }
    }
}

private func sumFiber(_ values: [Double?]) -> Double? {
    guard !values.isEmpty, values.allSatisfy({ $0 != nil }) else { return nil }
    return values.compactMap { $0 }.reduce(0, +)
}
private func validFiberText(_ text: String) -> Bool {
    if text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return true }
    guard let value = Double(text), value.isFinite, value >= 0, value <= 5000 else { return false }
    return true
}
private func fiberLabel(_ value: Double?) -> String {
    value.map { "Fiber \($0.formatted(.number.precision(.fractionLength(0...1))))g" } ?? "Fiber unknown"
}
