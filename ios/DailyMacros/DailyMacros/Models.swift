import Foundation

// MARK: - API Response Types

struct User: Codable {
    let id: String
    let name: String?
    let email: String?
    let picture: String?
    let provider: String?
    let timezone: String?
    let optionalDiagnosticsEnabled: Bool?
    let isAdmin: Bool?
    let setupTutorialResetAt: String?
    let features: UserFeatures?

    init(
        id: String,
        name: String?,
        email: String?,
        picture: String?,
        provider: String?,
        timezone: String? = nil,
        optionalDiagnosticsEnabled: Bool? = nil,
        isAdmin: Bool? = nil,
        setupTutorialResetAt: String? = nil,
        features: UserFeatures? = nil
    ) {
        self.id = id
        self.name = name
        self.email = email
        self.picture = picture
        self.provider = provider
        self.timezone = timezone
        self.optionalDiagnosticsEnabled = optionalDiagnosticsEnabled
        self.isAdmin = isAdmin
        self.setupTutorialResetAt = setupTutorialResetAt
        self.features = features
    }

    var sexualActivityEnabled: Bool {
        features?.sexualActivity == true
    }
}

struct UserFeatures: Codable {
    let sexualActivity: Bool?
}

struct MeResponse: Codable {
    let user: User?
    let credential: CredentialStatus?
}

struct CredentialStatus: Codable {
    let kind: String
    let expiresAt: String?
    let rotateWithinDays: Int?
}

struct AccountPreferencesResponse: Codable {
    let ok: Bool
    let user: User?
}

struct IntegrationDataAccessResponse: Codable, Equatable, Sendable {
    let sources: [IntegrationDataSource]
}

struct IntegrationDataSource: Codable, Equatable, Identifiable, Sendable {
    let id: String
    let displayName: String
    let connected: Bool
    let available: Bool
    let unavailableReason: String?
    let configurationRequired: Bool
    let dataTypes: [IntegrationDataType]
}

struct IntegrationDataType: Codable, Equatable, Identifiable, Sendable {
    let id: String
    let displayName: String
    let detail: String?
    let read: IntegrationDirectionCapability
    let write: IntegrationDirectionCapability
    let selection: IntegrationDirectionSelection?
    /// Optional data types (for example Apple Health Activity and Heart) are
    /// off until the user turns them on: a missing selection means no access
    /// and never makes the source require review. Older servers omit the
    /// field, which decodes as a required (non-optional) type.
    var optional: Bool? = nil

    var isOptional: Bool { optional == true }
}

struct IntegrationDirectionCapability: Codable, Equatable, Sendable {
    let supported: Bool
    let disabledReason: String?
}

struct IntegrationDirectionSelection: Codable, Equatable, Sendable {
    let readEnabled: Bool
    let writeEnabled: Bool

    static let denied = IntegrationDirectionSelection(
        readEnabled: false,
        writeEnabled: false
    )

    var readOnly: IntegrationDirectionSelection {
        IntegrationDirectionSelection(readEnabled: readEnabled, writeEnabled: false)
    }
}

struct IntegrationDataAccessUpdate: Codable, Equatable, Sendable {
    let dataTypes: [IntegrationDataTypeUpdate]
}

struct IntegrationDataTypeUpdate: Codable, Equatable, Sendable {
    let id: String
    let readEnabled: Bool
    let writeEnabled: Bool
}

struct Entry: Codable, Identifiable, Sendable {
    let id: Int
    let itemName: String
    let quantity: Double
    let unit: String?
    let calories: Double
    let protein: Double
    let carbs: Double
    let fat: Double
    var fiber: Double? = nil
    let consumedAt: String
    let day: String?
    let mealGroup: String?
    let mealName: String?
    let mealQuantity: Double?
    let mealUnit: String?
}

enum NutritionDayState: String, Codable, Sendable {
    case complete
    case partial
    case unknown
}

struct DayCompleteness: Codable, Sendable {
    let day: String
    let state: NutritionDayState
    let explicit: Bool
    let eligibleForNutritionAnalysis: Bool
    let suggestedState: NutritionDayState?
    let suggestionReason: String?
    let timezone: String
    let updatedAt: String?
}

struct DailyTotals: Codable, Sendable {
    let day: String
    let calories: Double
    let protein: Double
    let carbs: Double
    let fat: Double
    var fiber: Double? = nil
    let completeness: DayCompleteness?

    init(
        day: String,
        calories: Double,
        protein: Double,
        carbs: Double,
        fat: Double,
        fiber: Double? = nil,
        completeness: DayCompleteness? = nil
    ) {
        self.day = day
        self.calories = calories
        self.protein = protein
        self.carbs = carbs
        self.fat = fat
        self.fiber = fiber
        self.completeness = completeness
    }
}

/// A display-only sample. Never discard raw history or change completeness records.
struct MacroTrendSummary {
    let rows: [DailyTotals]
    let periodDays: Int
    let partialDays: Int

    var completeDays: Int { rows.count }
    var unmarkedDays: Int { max(0, periodDays - completeDays - partialDays) }

    init(rows: [DailyTotals], scope: String, today: Date, timeZone: TimeZone) {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        let days = scope == "year" ? 365 : scope == "month" ? 30 : 7
        let formatter = DateFormatter()
        formatter.calendar = calendar
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = timeZone
        formatter.dateFormat = "yyyy-MM-dd"
        // End the window yesterday so an in-progress today doesn't count against
        // coverage; once today is marked complete, roll forward to include it.
        let startOfToday = calendar.startOfDay(for: today)
        let todayKey = formatter.string(from: startOfToday)
        let todayComplete = rows.contains { $0.day == todayKey && $0.completeness?.state == .complete }
        let end = todayComplete ? startOfToday : calendar.date(byAdding: .day, value: -1, to: startOfToday)!
        let start = calendar.date(byAdding: .day, value: 1 - days, to: end)!
        let firstDay = formatter.string(from: start)
        let lastDay = formatter.string(from: end)
        let windowRows = rows.filter { $0.day >= firstDay && $0.day <= lastDay }
        self.rows = windowRows.filter { $0.completeness?.state == .complete }
        self.periodDays = days
        self.partialDays = windowRows.filter { $0.completeness?.state == .partial }.count
    }

    func rows(for macro: String) -> [DailyTotals] {
        macro == "fiber" ? rows.filter { $0.fiber != nil } : rows
    }

    func average(for macro: String) -> Double? {
        let rows = rows(for: macro)
        guard !rows.isEmpty else { return nil }
        let total = rows.reduce(0.0) { sum, row in
            switch macro {
            case "protein": return sum + row.protein
            case "carbs": return sum + row.carbs
            case "fat": return sum + row.fat
            case "fiber": return sum + (row.fiber ?? 0)
            default: return sum + row.calories
            }
        }
        return total / Double(rows.count)
    }
}

enum NutritionDayReviewFilter: String, CaseIterable, Identifiable {
    case needsReview = "Needs review"
    case complete = "Complete"
    case all = "All"

    var id: String { rawValue }

    func includes(_ state: NutritionDayState) -> Bool {
        switch self {
        case .needsReview: return state != .complete
        case .complete: return state == .complete
        case .all: return true
        }
    }
}

/// Account-calendar dates for navigation only; missing days have no inferred nutrition or completion.
struct NutritionDayReview {
    struct Day: Identifiable {
        let day: String
        let date: Date
        let state: NutritionDayState

        var id: String { day }
        var statusLabel: String {
            switch state {
            case .complete: return "Complete"
            case .partial: return "Partial"
            case .unknown: return "Unmarked"
            }
        }
    }

    let days: [Day]

    init(rows: [DailyTotals], scope: String, today: Date, timeZone: TimeZone) {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        let formatter = DateFormatter()
        formatter.calendar = calendar
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = timeZone
        formatter.dateFormat = "yyyy-MM-dd"
        let count = scope == "year" ? 365 : scope == "month" ? 30 : 7
        let end = calendar.startOfDay(for: today)
        let statuses = rows.reduce(into: [String: NutritionDayState]()) {
            $0[$1.day] = $1.completeness?.state ?? .unknown
        }
        days = (0..<count).compactMap { offset in
            guard let date = calendar.date(byAdding: .day, value: -offset, to: end) else { return nil }
            let day = formatter.string(from: date)
            return Day(day: day, date: date, state: statuses[day] ?? .unknown)
        }
    }

    func days(matching filter: NutritionDayReviewFilter) -> [Day] {
        days.filter { filter.includes($0.state) }
    }
}

struct SevenDayAverage: Codable, Sendable {
    let daysWithData: Int
    let calories: Double
    let protein: Double
    let carbs: Double
    let fat: Double
    var fiber: Double? = nil
}

struct MacroTargets: Codable, Sendable {
    let calories: Double
    let protein: Double
    let carbs: Double
    let fat: Double
    var fiber: Double? = nil
    let workouts: Double
    let workoutCalories: Double?
    let sleepHours: Double?

    enum CodingKeys: String, CodingKey {
        case calories, protein, carbs, fat, fiber, workouts
        case workoutCalories = "workout_calories"
        case sleepHours = "sleep_hours"
    }
}

struct Pagination: Codable, Sendable {
    let limit: Int
    let offset: Int
    let returned: Int
}

struct DashboardResponse: Codable, Sendable {
    let currentDayTotals: DailyTotals
    let previousDays: [DailyTotals]
    let sevenDayAverage: SevenDayAverage
    let entries: [Entry]
    let targets: MacroTargets
    let pagination: Pagination?
}

struct TodayResponse: Codable {
    let generatedAt: String
    let summary: TodaySummary
    let context: TodayContext
}

struct TodayContext: Codable {
    let dashboard: DashboardResponse
    let workouts: WorkoutsResponse
    let weights: WeightEntriesResponse
    let weightTarget: WeightTarget
    let sleep: SleepEntriesResponse
}

struct TodaySummary: Codable {
    let generatedAt: String
    let day: String
    let macros: TodayMacroSummary
    let workout: TodayWorkoutSummary
    let weight: TodayWeightSummary
    let recovery: TodayRecoverySummary
    let empty: Bool
}

struct TodayMacroSummary: Codable {
    let totals: DailyTotals
    let targets: TodayMacroTargets
    let remaining: TodayMacroRemaining
    let state: String
}

struct TodayMacroTargets: Codable {
    let calories: Double
    let protein: Double
    let carbs: Double
    let fat: Double
    var fiber: Double? = nil
    let workouts: Double
    let workoutCalories: Double
    let sleepHours: Double
}

struct TodayMacroRemaining: Codable {
    let calories: Double?
    let protein: Double?
    let carbs: Double?
    let fat: Double?
}

struct TodayWorkoutSummary: Codable {
    let state: String
    let loggedCount: Int
    let activeCalories: Double
    let latestDescription: String?
    let weeklyActiveDays: Int
    let targetPerWeek: Double
}

struct TodayWeightSummary: Codable {
    let state: String
    let latestWeight: Double?
    let lastLoggedAt: String?
    let daysSinceLast: Int?
    let cadenceDays: Int
    let nextDueAt: String?
    let source: String?
    let targetWeight: Double?
    let targetDate: String?
}

struct TodayRecoverySummary: Codable {
    let state: String
    let sleepHours: Double?
    let wakeUps: Double?
    let quality: Int?
    let lastLoggedAt: String?
    let ageHours: Int?
    let source: String?
    let sourceLabel: String
    let ouraStatus: String
}

struct WeightEntry: Codable, Identifiable, Sendable {
    let id: Int
    let weight: Double
    let loggedAt: String
    let day: String?
    let targetWeight: Double?
    let targetDate: String?
    let source: String?
    let externalId: String?
}

struct WeightEntriesResponse: Codable {
    let entries: [WeightEntry]
    let pagination: Pagination?
}

struct WeightTarget: Codable, Sendable {
    let targetWeight: Double?
    let targetDate: String?
    let effectiveDate: String?
}

struct WorkoutEntry: Codable, Identifiable, Sendable {
    let id: Int
    let description: String
    let intensity: String
    let durationHours: Double
    let caloriesBurned: Double
    let loggedAt: String
    let source: String?
    let externalId: String?
}

struct WorkoutDailyCalories: Codable, Sendable {
    let day: String
    let calories: Double
    let targetCalories: Double?
    let targetWorkouts: Double?
}

struct WorkoutsResponse: Codable {
    var daysCounted: Int? = nil
    let entries: [WorkoutEntry]
    let dailyCalories: [WorkoutDailyCalories]
    let pagination: Pagination?
}

struct SavedItemComponent: Codable, Sendable, Hashable {
    let itemName: String
    let quantity: Double
    let unit: String?
    let calories: Double
    let protein: Double
    let carbs: Double
    let fat: Double
    var fiber: Double? = nil
}

struct SavedItem: Codable, Identifiable, Sendable {
    let id: Int
    let name: String
    let quantity: Double
    let unit: String?
    let calories: Double
    let protein: Double
    let carbs: Double
    let fat: Double
    var fiber: Double? = nil
    let components: [SavedItemComponent]?
    let usageCount: Int
    var sourceDetail: String? = nil
    /// When an entry from this item was last logged; nil if never, or from an older server.
    var lastUsedAt: String? = nil
}

struct ParsedMealItem: Codable {
    var itemName: String
    var quantity: Double
    var unit: String?
    var calories: Double
    var protein: Double
    var carbs: Double
    var fat: Double
    var fiber: Double? = nil
}

struct ParseMealResponse: Codable {
    let items: [ParsedMealItem]
    let mealName: String?
    let mealQuantity: Double?
    let mealUnit: String?
}

struct BarcodeLookupResponse: Codable {
    let barcode: String
    let found: Bool?
    let source: String?
    let productName: String?
    let brand: String?
    let servingSize: String?
    let item: ParsedMealItem?
    let message: String?
}

struct ParseWorkoutResponse: Codable {
    let description: String
    let intensity: String
    let durationHours: Double
    let caloriesBurned: Double
}

struct VersionResponse: Codable {
    let appBuild: String
    let packageVersion: String?
    let nodeVersion: String?
    let startedAt: String?
}

struct ApiToken: Codable, Identifiable {
    let id: Int
    let name: String
    let token: String?
    let createdAt: String
    let expiresAt: String?
    let lastUsedAt: String?
    let current: Bool?
}

struct ApiTokenListResponse: Codable {
    let tokens: [ApiToken]
}

struct AuthSession: Codable, Identifiable {
    let id: String
    let kind: String
    let name: String
    let createdAt: String
    let expiresAt: String?
    let lastUsedAt: String?
    let current: Bool
}

struct AuthSessionListResponse: Codable {
    let sessions: [AuthSession]
}

struct RotatedCredentialResponse: Codable {
    let id: Int
    let name: String
    let token: String
    let createdAt: String
    let expiresAt: String
}

struct OkResponse: Codable {
    let ok: Bool
}

struct OuraStatusResponse: Codable, Sendable {
    let configured: Bool
    let connected: Bool
    let state: String
    let requestedScopes: [String]
    let grantedScopes: [String]
    let lastSyncedAt: String?
    let lastWebhookAt: String?
    let lastError: String?
    let updateMode: String
    let expectedUpdateDelaySeconds: Int?
    let webhookSubscriptions: Int
    let missingConfiguration: [String]
}

struct OuraAuthorizationResponse: Codable {
    let authorizationUrl: String
}

struct OuraSyncResponse: Codable {
    let ok: Bool
    let syncedAt: String
    let counts: [String: Int]
}

struct OuraDocument: Codable, Sendable {
    let dataType: String
    let providerDocumentId: String
    let day: String?
    let recordedAt: String?
    let data: [String: JSONValue]
    let syncedAt: String
    let updatedAt: String
}

struct OuraDocumentsResponse: Codable, Sendable {
    let documents: [OuraDocument]
}

struct OuraSleepSummary: Identifiable, Equatable, Sendable {
    let id: String
    let day: String?
    let startedAt: Date
    let endedAt: Date?
    let durationHours: Double
    let score: Int?
    let deepSleepHours: Double?
    let remSleepHours: Double?
    let type: String?
    let syncedAt: Date?
}

enum OuraSleepSummaryBuilder {
    static func build(
        sleepDocuments: [OuraDocument],
        dailySleepDocuments: [OuraDocument]
    ) -> [OuraSleepSummary] {
        let scoresByDay = dailySleepDocuments.reduce(into: [String: Int]()) { scores, document in
            guard document.dataType == "daily_sleep",
                  let day = document.day,
                  let score = number(document.data["score"]),
                  (0...100).contains(score) else { return }
            scores[day] = Int(score.rounded())
        }

        return sleepDocuments.compactMap { document in
            guard document.dataType == "sleep",
                  let startedAtString = string(document.data["bedtimeStart"]),
                  let startedAt = parseTimestamp(startedAtString) else {
                return nil
            }

            let endedAt = string(document.data["bedtimeEnd"]).flatMap(parseTimestamp)
            let reportedSeconds = number(document.data["totalSleepSeconds"])
            guard let durationSeconds = reportedSeconds,
                  durationSeconds > 0,
                  durationSeconds <= 24 * 60 * 60 else {
                return nil
            }

            return OuraSleepSummary(
                id: document.providerDocumentId,
                day: document.day,
                startedAt: startedAt,
                endedAt: endedAt,
                durationHours: durationSeconds / 3600,
                score: document.day.flatMap { scoresByDay[$0] },
                deepSleepHours: positiveHours(document.data["deepSleepSeconds"]),
                remSleepHours: positiveHours(document.data["remSleepSeconds"]),
                type: string(document.data["type"]),
                syncedAt: parseTimestamp(document.syncedAt)
            )
        }
        .sorted { $0.startedAt > $1.startedAt }
    }

    private static func number(_ value: JSONValue?) -> Double? {
        guard let value,
              case .number(let number) = value,
              number.isFinite else { return nil }
        return number
    }

    private static func string(_ value: JSONValue?) -> String? {
        guard let value,
              case .string(let string) = value else { return nil }
        let trimmed = string.trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? nil : trimmed
    }

    private static func positiveHours(_ value: JSONValue?) -> Double? {
        guard let seconds = number(value), seconds > 0 else { return nil }
        return seconds / 3600
    }

    private static func parseTimestamp(_ value: String) -> Date? {
        let fractional = ISO8601DateFormatter()
        fractional.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = fractional.date(from: value) {
            return date
        }

        let wholeSeconds = ISO8601DateFormatter()
        wholeSeconds.formatOptions = [.withInternetDateTime]
        return wholeSeconds.date(from: value)
    }
}

enum JSONValue: Codable, Sendable {
    case string(String)
    case number(Double)
    case bool(Bool)
    case object([String: JSONValue])
    case array([JSONValue])
    case null

    init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        if container.decodeNil() { self = .null }
        else if let value = try? container.decode(Bool.self) { self = .bool(value) }
        else if let value = try? container.decode(Double.self) { self = .number(value) }
        else if let value = try? container.decode(String.self) { self = .string(value) }
        else if let value = try? container.decode([String: JSONValue].self) { self = .object(value) }
        else if let value = try? container.decode([JSONValue].self) { self = .array(value) }
        else { throw DecodingError.dataCorruptedError(in: container, debugDescription: "Unsupported JSON value") }
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()
        switch self {
        case .string(let value): try container.encode(value)
        case .number(let value): try container.encode(value)
        case .bool(let value): try container.encode(value)
        case .object(let value): try container.encode(value)
        case .array(let value): try container.encode(value)
        case .null: try container.encodeNil()
        }
    }
}

struct StarterQuickAddsResponse: Codable {
    let ok: Bool
    let addedCount: Int
    let addedIds: [Int]?
}

struct CopyEntriesResponse: Codable {
    let ok: Bool
    let copiedCount: Int
}

struct WorkoutMutationResponse: Codable {
    let ok: Bool
    let id: Int?
    let created: Bool?
}

struct EntryMutationResponse: Codable {
    let ok: Bool
    let id: Int?
    let created: Bool?
}

struct CreatedIdResponse: Codable {
    let id: Int
}

struct CombineResponse: Codable {
    let ok: Bool
    let mealGroup: String
}

struct SyncWorkoutsResponse: Codable {
    let message: String?
    let syncedCount: Int
}

struct ErrorResponse: Codable {
    let error: String
    let requestId: String?
}

// MARK: - Daily Totals

struct DailyTotalsResponse: Codable {
    let dailyTotals: [DailyTotals]
    let targets: MacroTargets
}

struct DayCompletenessResponse: Codable {
    let ok: Bool?
    let completeness: DayCompleteness
}

// MARK: - Analysis

struct AnalysisReport: Codable, Identifiable {
    let id: Int
    let periodDays: Int
    let report: AnalysisReportJson
    let createdAt: String
}

struct AnalysisReportJson: Codable {
    let summary: String?
    let goalAlignment: GoalAlignment?
    let progress: [String]?
    let needsImprovement: [String]?
    let nextWeekPlan: [String]?
    let weekOverWeek: WeekOverWeek?
    let nutritionSignals: NutritionSignals?
    let adherence: AnalysisAdherence?
    let dataConfidence: DataConfidence?
    let confidence: String?
}

struct GoalAlignment: Codable {
    let goal: String?
    let status: String?
    let score: Double?
    let reason: String?
}

struct WeekOverWeek: Codable {
    let weightChangeDelta: Double?
    let avgCaloriesDelta: Double?
    let avgProteinDelta: Double?
    let workoutHoursDelta: Double?
}

struct AnalysisAdherence: Codable {
    let mealLoggingPct: Double?
    let completeDayCoveragePct: Double?
    let completeDayCount: Int?
    let partialDayCount: Int?
    let unknownDayCount: Int?
    let nutritionSampleCount: Int?
    let calorieTargetDelta: Double?
    let calorieTargetDeltaPct: Double?
    let proteinTargetDelta: Double?
    let proteinTargetDeltaPct: Double?
    let completedWorkoutCount: Int?
    let plannedWorkoutCount: Int?
}

struct NutritionSignals: Codable {
    let proteinConsistency: String?
    let calorieVolatility: Double?
    let lateNightEatingPct: Double?
    let weekendCalorieDrift: Double?
}

struct DataConfidence: Codable {
    let score: Double?
    let notes: String?
}

struct AnalysisReportResponse: Codable {
    let report: AnalysisReport?
}

// MARK: - Health (Sexual Activity)

struct HealthEntry: Codable, Identifiable {
    let id: Int
    let type: String
    let loggedAt: String
    let source: String?
    let externalId: String?
}

struct HealthDailyTypes: Codable {
    let day: String
    let types: [String]
    var counts: [String: Int]? = nil
}

struct HealthEntriesResponse: Codable {
    var daysCounted: Int? = nil
    let entries: [HealthEntry]
    let dailyTypes: [HealthDailyTypes]
    let pagination: Pagination?
}

// MARK: - Sleep

struct SleepEntry: Codable, Identifiable, Sendable {
    let id: Int
    let durationHours: Double
    let wakeUps: Int
    let quality: Int?
    let notes: String?
    let loggedAt: String
    let source: String?
    let externalId: String?
    var healthkitMetadata: [String: JSONValue]? = nil
}

struct SleepDailyTotals: Codable, Sendable {
    let day: String
    let totalHours: Double
    let targetHours: Double?
}

struct SleepEntriesResponse: Codable {
    let entries: [SleepEntry]
    let dailyTotals: [SleepDailyTotals]
    let pagination: Pagination?
}

enum SleepTimelineOrigin: Sendable {
    case app(SleepEntry)
    case oura(OuraSleepSummary)
}

struct SleepTimelineSession: Identifiable, Sendable {
    let id: String
    let startedAt: Date
    let origin: SleepTimelineOrigin

    var isOura: Bool {
        if case .oura = origin {
            return true
        }
        return false
    }
}

enum SleepTimelineBuilder {
    static func sessions(
        appEntries: [SleepEntry],
        ouraSummaries: [OuraSleepSummary]
    ) -> [SleepTimelineSession] {
        let appSessions = appEntries.compactMap { entry -> SleepTimelineSession? in
            guard let startedAt = parseTimestamp(entry.loggedAt) else { return nil }
            return SleepTimelineSession(
                id: "app-\(entry.id)",
                startedAt: startedAt,
                origin: .app(entry)
            )
        }
        let ouraSessions = ouraSummaries.map { summary in
            SleepTimelineSession(
                id: "oura-\(summary.id)",
                startedAt: summary.startedAt,
                origin: .oura(summary)
            )
        }

        return (appSessions + ouraSessions).sorted {
            if $0.startedAt == $1.startedAt {
                return $0.id < $1.id
            }
            return $0.startedAt > $1.startedAt
        }
    }

    static func dailyTotals(
        appTotals: [SleepDailyTotals],
        ouraSummaries: [OuraSleepSummary],
        calendar: Calendar? = nil
    ) -> [SleepDailyTotals] {
        struct Accumulator {
            var totalHours: Double
            var targetHours: Double?
        }

        let resolvedCalendar = calendar ?? defaultCalendar
        var totalsByDay: [String: Accumulator] = [:]
        for total in appTotals where total.totalHours.isFinite && total.totalHours > 0 {
            let existing = totalsByDay[total.day]
            totalsByDay[total.day] = Accumulator(
                totalHours: (existing?.totalHours ?? 0) + total.totalHours,
                targetHours: existing?.targetHours ?? total.targetHours
            )
        }

        for summary in ouraSummaries where summary.durationHours.isFinite && summary.durationHours > 0 {
            let day = normalizedDay(
                summary.day,
                fallback: summary.startedAt,
                calendar: resolvedCalendar
            )
            let existing = totalsByDay[day]
            totalsByDay[day] = Accumulator(
                totalHours: (existing?.totalHours ?? 0) + summary.durationHours,
                targetHours: existing?.targetHours
            )
        }

        return totalsByDay
            .map { day, accumulator in
                SleepDailyTotals(
                    day: day,
                    totalHours: accumulator.totalHours,
                    targetHours: accumulator.targetHours
                )
            }
            .sorted { $0.day < $1.day }
    }

    private static var defaultCalendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "America/New_York") ?? .current
        return calendar
    }

    private static func normalizedDay(
        _ day: String?,
        fallback date: Date,
        calendar: Calendar
    ) -> String {
        if let day, isValidDay(day, calendar: calendar) {
            return day
        }

        let formatter = DateFormatter()
        formatter.calendar = calendar
        formatter.timeZone = calendar.timeZone
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter.string(from: date)
    }

    private static func isValidDay(_ value: String, calendar: Calendar) -> Bool {
        guard value.range(
            of: #"^\d{4}-\d{2}-\d{2}$"#,
            options: .regularExpression
        ) != nil else { return false }

        let formatter = DateFormatter()
        formatter.calendar = calendar
        formatter.timeZone = calendar.timeZone
        formatter.dateFormat = "yyyy-MM-dd"
        formatter.isLenient = false
        return formatter.date(from: value) != nil
    }

    private static func parseTimestamp(_ value: String) -> Date? {
        let fractional = ISO8601DateFormatter()
        fractional.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = fractional.date(from: value) {
            return date
        }
        return ISO8601DateFormatter().date(from: value)
    }
}

struct CoachDismissalRecord: Codable {
    let type: String
    let key: String
    let dismissedUntil: String?
    let updatedAt: String?
}

struct CoachDismissalsResponse: Codable {
    let dismissals: [CoachDismissalRecord]
}

struct AppleSignInUser: Codable {
    let id: String
    let name: String?
    let email: String?
}

struct AppleSignInResponse: Codable {
    let ok: Bool
    let token: String
    let user: AppleSignInUser
}

struct WaistEntry: Codable, Identifiable {
    let id: Int
    let readings: [Double]
    let unit: String
    let method: String
    let valueCm: Double
    let notes: String
    let loggedAt: String
    let day: String
    var time: String? = nil
    var average: Double { valueCm / (unit == "in" ? 2.54 : 1) }
    var methodLabel: String { method == "navel_relaxed" ? "At navel, relaxed" : "Midpoint, relaxed" }
}
struct WaistResponse: Codable {
    let entries: [WaistEntry]
    let hasMore: Bool
}

struct ProgressCheckin: Codable, Identifiable {
    struct Photo: Codable, Identifiable { let id: String; let view: String }
    struct Waist: Codable { let valueCm: Double; let method: String; let day: String }
    let id: String
    let day: String
    let notes: String
    let averageWeight: Double?
    let weightDays: Int
    let waist: Waist?
    let photos: [Photo]
    var waistEntry: WaistEntry? = nil
}
struct CheckinWaistInput: Encodable {
    let readings: [Double]
    let unit: String
    let method: String
    let notes: String
    let time: String
}
struct CheckinSaveResult {
    let id: String
    let queued: Bool
}
struct ProgressCheckinsResponse: Codable {
    let entries: [ProgressCheckin]
    let hasMore: Bool
    let photosConfigured: Bool
}
struct ProgressPhotoURL: Codable { let url: URL }

// Server-backed recovery presentation; never pass to narration or analysis.
struct RecoveryMetric: Codable, Identifiable, Sendable {
    let id: String
    let label: String
    let value: Double?
    let unit: String
    let count: Int?
    let direction: String?
}
struct RecoveryAnnotations: Codable, Sendable {
    let quality: Int?
    let notes: String?
    let wakeUps: Int?
}
struct RecoverySession: Codable, Identifiable, Sendable {
    let id: String
    let day: String
    let startedAt: String
    let endedAt: String?
    let type: String
    let durationHours: Double
    let score: Double?
    let readiness: Double?
    let source: String
    let syncedAt: String
    let fields: [RecoveryMetric]
    let annotations: RecoveryAnnotations
}
struct RecoveryResponse: Codable, Sendable {
    let source: String
    let timezone: String
    let targetHours: Double
    let connectionState: String
    let freshness: String
    let lastSyncedAt: String?
    let latest: RecoverySession?
    let sessions: [RecoverySession]
    let trends: [RecoveryMetric]
    let dailyTotals: [SleepDailyTotals]
}


// MARK: - History request ordering

/// A refresh supersedes older pages; only its response may update the current scope.
struct ScopedHistoryLoad {
    struct Request: Equatable {
        let id = UUID()
        let scope: String
    }

    private(set) var currentRequest: Request?
    private(set) var isLoading = false

    mutating func begin(scope: String, reset: Bool = true) -> Request? {
        if !reset && (isLoading || currentRequest?.scope != scope) { return nil }
        let request = Request(scope: scope)
        currentRequest = request
        isLoading = true
        return request
    }

    func isCurrent(_ request: Request, scope: String) -> Bool {
        currentRequest == request && request.scope == scope
    }

    mutating func finish(_ request: Request) {
        if currentRequest == request { isLoading = false }
    }
}

// MARK: - Apple Health daily metrics

/// One local-calendar day of one Apple Health metric, as sent to
/// `POST /health-metrics`. Re-sending the same day and metric replaces it.
struct HealthMetricDayPayload: Codable, Equatable, Sendable {
    let date: String
    let metric: String
    let value: Double
    let sampleCount: Int
}

struct HealthMetricsUpload: Codable, Equatable, Sendable {
    let source: String
    let days: [HealthMetricDayPayload]
}

struct HealthMetricsUploadResponse: Codable, Equatable, Sendable {
    let upserted: Int
    let skipped: Int
    /// Ids the server skipped because its table does not accept them yet;
    /// absent from older servers.
    var unsupportedMetrics: [String]? = nil
}

private let metersPerMile = 1609.344
private let inchesPerMeter = 1 / 0.0254

/// One day of Apple Health metrics. Fields added after the first release are
/// optional `var`s with defaults, so older servers that omit them decode.
struct HealthMetricsDay: Codable, Equatable, Identifiable, Sendable {
    let day: String
    let steps: Double?
    let activeEnergyKcal: Double?
    let exerciseMinutes: Double?
    let restingHeartRate: Double?
    let hrvMs: Double?
    let vo2max: Double?
    var walkingRunningDistanceM: Double? = nil
    var flightsClimbed: Double? = nil
    var walkingSpeedMps: Double? = nil
    var walkingStepLengthM: Double? = nil
    var heartRateAvgBpm: Double? = nil
    var heartRateMinBpm: Double? = nil
    var respiratoryRateBrpm: Double? = nil
    var oxygenSaturationPct: Double? = nil

    var id: String { day }

    /// US display units derived from the stored SI values.
    var walkingRunningDistanceMiles: Double? { walkingRunningDistanceM.map { $0 / metersPerMile } }
}

struct HealthMetricsPeriodSummary: Codable, Equatable, Sendable {
    let daysWithData: Int?
    let avgSteps: Double?
    let avgActiveEnergyKcal: Double?
    let avgExerciseMinutes: Double?
    let avgRestingHeartRate: Double?
    let avgHrvMs: Double?
    let latestVo2Max: Double?
    var avgWalkingRunningDistanceM: Double? = nil
    var avgFlightsClimbed: Double? = nil
    var avgWalkingSpeedMps: Double? = nil
    var avgWalkingStepLengthM: Double? = nil
    var avgHeartRateAvgBpm: Double? = nil
    /// Mean of the daily minimum heart rates.
    var avgHeartRateMinBpm: Double? = nil
    /// Lowest daily minimum heart rate in the period.
    var lowestHeartRateMinBpm: Double? = nil
    var avgRespiratoryRateBrpm: Double? = nil
    var avgOxygenSaturationPct: Double? = nil

    var avgWalkingRunningDistanceMiles: Double? { avgWalkingRunningDistanceM.map { $0 / metersPerMile } }
    var avgWalkingSpeedMph: Double? { avgWalkingSpeedMps.map { $0 * 3600 / metersPerMile } }
    var avgWalkingStepLengthInches: Double? { avgWalkingStepLengthM.map { $0 * inchesPerMeter } }
}

struct HealthMetricsSummary: Codable, Equatable, Sendable {
    let current: HealthMetricsPeriodSummary?
    let previous: HealthMetricsPeriodSummary?
}

struct HealthMetricsResponse: Codable, Equatable, Sendable {
    let scope: String?
    /// `false` while the server's metrics table is not migrated yet.
    let enabled: Bool?
    let days: [HealthMetricsDay]
    let summary: HealthMetricsSummary?

    var isEnabled: Bool { enabled != false }

    private enum CodingKeys: String, CodingKey {
        case scope, enabled, days, summary
    }

    init(
        scope: String?,
        enabled: Bool?,
        days: [HealthMetricsDay],
        summary: HealthMetricsSummary?
    ) {
        self.scope = scope
        self.enabled = enabled
        self.days = days
        self.summary = summary
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        scope = try container.decodeIfPresent(String.self, forKey: .scope)
        enabled = try container.decodeIfPresent(Bool.self, forKey: .enabled)
        days = try container.decodeIfPresent([HealthMetricsDay].self, forKey: .days) ?? []
        summary = try container.decodeIfPresent(HealthMetricsSummary.self, forKey: .summary)
    }
}
