import React, { useEffect, useState } from "react";
import {
  SafeAreaView,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Alert,
  ActivityIndicator,
  Share,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Clipboard from "@react-native-clipboard/clipboard";

type SavedQuestion = {
  id: string;
  question: string;
  category: string;
  createdAt: number;
};

type ConversationMessage = {
  role: "user" | "assistant";
  content: string;
};

type SavedConversation = {
  id: string;
  title: string;
  messages: ConversationMessage[];
  category: string;
  createdAt: number;
};

const OPENAI_API_KEY =
  ""; //replace the openapi key

const STORAGE_QUESTIONS_KEY = "naijaaffairs:questions";
const STORAGE_CONVERSATIONS_KEY = "naijaaffairs:conversations";

const CATEGORIES = [
  "General Culture",
  "Traditions & Customs",
  "Languages & Dialects",
  "Food & Cuisine",
  "Social Etiquette",
  "Festivals & Celebrations",
  "Regional Differences",
  "History & Heritage",
  "Music & Arts",
  "Business Culture",
];

/* ==========================================
   Helper for OpenAI Chat Completion
   ========================================== */
async function callOpenAI(
  promptMessages: { role: "system" | "user" | "assistant"; content: string }[],
  max_tokens = 1500,
  temperature = 0.7
): Promise<string> {
  const body = {
    model: "gpt-4o-mini",
    messages: promptMessages,
    max_tokens,
    temperature,
  };

  const resp = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${OPENAI_API_KEY}`,
    },
    body: JSON.stringify(body),
  });

  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`OpenAI error: ${resp.status} ${text}`);
  }

  const data = await resp.json();
  return data?.choices?.[0]?.message?.content ?? "";
}

/* ==========================================
   Naija Affairs App
   ========================================== */
export default function NaijaAffairsApp() {
  // Current question/conversation
  const [question, setQuestion] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("General Culture");
  const [currentConversation, setCurrentConversation] = useState<ConversationMessage[]>([]);
  
  // Saved data
  const [savedQuestions, setSavedQuestions] = useState<SavedQuestion[]>([]);
  const [savedConversations, setSavedConversations] = useState<SavedConversation[]>([]);

  // UI states
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<"ask" | "saved" | "explore">("ask");
  const [showCategoryPicker, setShowCategoryPicker] = useState(false);

  /* ==========================================
     Load Saved Data
     ========================================== */
  useEffect(() => {
    (async () => {
      try {
        const q = await AsyncStorage.getItem(STORAGE_QUESTIONS_KEY);
        const c = await AsyncStorage.getItem(STORAGE_CONVERSATIONS_KEY);
        if (q) setSavedQuestions(JSON.parse(q));
        if (c) setSavedConversations(JSON.parse(c));
      } catch (e) {
        console.warn("Load storage error", e);
      }
    })();
  }, []);

  /* ==========================================
     Storage Helpers
     ========================================== */
  const persistQuestions = async (next: SavedQuestion[]) => {
    setSavedQuestions(next);
    await AsyncStorage.setItem(STORAGE_QUESTIONS_KEY, JSON.stringify(next));
  };

  const persistConversations = async (next: SavedConversation[]) => {
    setSavedConversations(next);
    await AsyncStorage.setItem(STORAGE_CONVERSATIONS_KEY, JSON.stringify(next));
  };

  const saveCurrentQuestion = async () => {
    if (!question.trim()) {
      Alert.alert("Empty question", "Please enter a question first.");
      return;
    }
    const entry: SavedQuestion = {
      id: `${Date.now()}`,
      question: question,
      category: selectedCategory,
      createdAt: Date.now(),
    };
    const next = [entry, ...savedQuestions];
    await persistQuestions(next);
    Alert.alert("Saved", "Question saved for later.");
  };

  const saveConversation = async () => {
    if (currentConversation.length === 0) {
      Alert.alert("Empty", "No conversation to save.");
      return;
    }

    const firstQuestion = currentConversation.find(m => m.role === "user")?.content || "Untitled";
    const entry: SavedConversation = {
      id: `${Date.now()}`,
      title: firstQuestion.substring(0, 50) + (firstQuestion.length > 50 ? "..." : ""),
      messages: currentConversation,
      category: selectedCategory,
      createdAt: Date.now(),
    };

    const next = [entry, ...savedConversations];
    await persistConversations(next);
    Alert.alert("Saved", "Conversation saved successfully.");
  };

  const deleteQuestion = async (id: string) => {
    const next = savedQuestions.filter((q) => q.id !== id);
    await persistQuestions(next);
  };

  const deleteConversation = async (id: string) => {
    const next = savedConversations.filter((c) => c.id !== id);
    await persistConversations(next);
  };

  const loadQuestion = (q: SavedQuestion) => {
    setQuestion(q.question);
    setSelectedCategory(q.category);
    setActiveTab("ask");
  };

  const loadConversation = (c: SavedConversation) => {
    setCurrentConversation(c.messages);
    setSelectedCategory(c.category);
    setActiveTab("ask");
  };

  /* ==========================================
     Utility
     ========================================== */
  const safeShowError = (e: unknown) => {
    console.error(e);
    Alert.alert("Error", (e as Error)?.message ?? "Unknown error");
  };

  const copyToClipboard = (text: string) => {
    Clipboard.setString(text);
    Alert.alert("Copied", "Text copied to clipboard.");
  };

  const shareText = async (text: string) => {
    try {
      await Share.share({ message: text });
    } catch { }
  };

  /* ==========================================
     Ask Question
     ========================================== */
  const askQuestion = async () => {
    if (!question.trim()) {
      Alert.alert("Empty question", "Please enter a question about Nigerian culture.");
      return;
    }

    setLoading(true);

    try {
      const systemPrompt = `You are Naija Affairs AI, an expert on Nigerian culture, traditions, social customs, languages, food, history, and regional differences. 

Your role is to:
- Provide accurate, respectful, and detailed information about Nigerian culture and society
- Explain cultural nuances, traditions, and social etiquette
- Help people understand regional differences across Nigeria (Yoruba, Igbo, Hausa, and other ethnic groups)
- Share insights about festivals, ceremonies, language, food, music, and customs
- Be culturally sensitive and promote understanding
- Cite specific examples when helpful

Category context: ${selectedCategory}

Provide informative, engaging answers that help users learn and appreciate Nigerian culture.`;

      const messages = [
        { role: "system" as const, content: systemPrompt },
        ...currentConversation,
        { role: "user" as const, content: question },
      ];

      const response = await callOpenAI(messages, 1500, 0.7);

      const newConversation = [
        ...currentConversation,
        { role: "user" as const, content: question },
        { role: "assistant" as const, content: response },
      ];

      setCurrentConversation(newConversation);
      setQuestion(""); // Clear input after sending
    } catch (e) {
      safeShowError(e);
    } finally {
      setLoading(false);
    }
  };

  /* ==========================================
     Quick Topic Suggestions
     ========================================== */
  const quickTopics = [
    { category: "Food & Cuisine", question: "What are the most popular Nigerian dishes and their origins?" },
    { category: "Languages & Dialects", question: "What are the major languages spoken in Nigeria and where?" },
    { category: "Traditions & Customs", question: "What are the traditional wedding customs in Nigeria?" },
    { category: "Festivals & Celebrations", question: "Tell me about major Nigerian festivals and celebrations" },
    { category: "Social Etiquette", question: "What social etiquette should I know when visiting Nigeria?" },
    { category: "Regional Differences", question: "What are the cultural differences between Nigerian regions?" },
  ];

  const handleQuickTopic = (topic: typeof quickTopics[0]) => {
    setQuestion(topic.question);
    setSelectedCategory(topic.category);
  };

  /* ==========================================
     New Conversation
     ========================================== */
  const startNewConversation = () => {
    setCurrentConversation([]);
    setQuestion("");
  };

  /* ==========================================
     Compare Cultures Feature
     ========================================== */
  const [compareRegion1, setCompareRegion1] = useState("");
  const [compareRegion2, setCompareRegion2] = useState("");
  const [compareAspect, setCompareAspect] = useState("");
  const [comparisonResult, setComparisonResult] = useState("");

  const compareCultures = async () => {
    if (!compareRegion1 || !compareRegion2 || !compareAspect) {
      Alert.alert("Missing info", "Please fill all comparison fields.");
      return;
    }

    setLoading(true);
    setComparisonResult("");

    try {
      const prompt = [
        {
          role: "system",
          content: "You are an expert on Nigerian regional cultures. Compare cultural aspects across different Nigerian regions accurately and respectfully.",
        },
        {
          role: "user",
          content: `Compare ${compareAspect} between ${compareRegion1} and ${compareRegion2} regions/ethnic groups in Nigeria. Highlight similarities, differences, and unique aspects of each.`,
        },
      ];

      const response = await callOpenAI(prompt, 1200, 0.7);
      setComparisonResult(response);
    } catch (e) {
      safeShowError(e);
    } finally {
      setLoading(false);
    }
  };

  /* ==========================================
     Render Functions
     ========================================== */
  const renderAskTab = () => (
    <View>
      {/* Category Selector */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Select Category</Text>
        <TouchableOpacity
          style={styles.categoryButton}
          onPress={() => setShowCategoryPicker(!showCategoryPicker)}
        >
          <Text style={styles.categoryButtonText}>{selectedCategory}</Text>
          <Text style={styles.categoryButtonArrow}>{showCategoryPicker ? "▲" : "▼"}</Text>
        </TouchableOpacity>

        {showCategoryPicker && (
          <View style={styles.categoryList}>
            {CATEGORIES.map((cat) => (
              <TouchableOpacity
                key={cat}
                style={styles.categoryItem}
                onPress={() => {
                  setSelectedCategory(cat);
                  setShowCategoryPicker(false);
                }}
              >
                <Text style={styles.categoryItemText}>{cat}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>

      {/* Quick Topics */}
      {currentConversation.length === 0 && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Quick Topics</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {quickTopics.map((topic, idx) => (
              <TouchableOpacity
                key={idx}
                style={styles.quickTopicBtn}
                onPress={() => handleQuickTopic(topic)}
              >
                <Text style={styles.quickTopicText}>{topic.category}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}

      {/* Conversation History */}
      {currentConversation.length > 0 && (
        <View style={styles.card}>
          <View style={styles.conversationHeader}>
            <Text style={styles.cardTitle}>Conversation</Text>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <TouchableOpacity style={styles.smallBtn} onPress={saveConversation}>
                <Text style={styles.smallBtnText}>Save</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.smallBtn} onPress={startNewConversation}>
                <Text style={styles.smallBtnText}>New</Text>
              </TouchableOpacity>
            </View>
          </View>

          <ScrollView style={styles.messageContainer}>
            {currentConversation.map((msg, idx) => (
              <View
                key={idx}
                style={[
                  styles.messageBubble,
                  msg.role === "user" ? styles.userBubble : styles.aiBubble,
                ]}
              >
                <Text style={styles.messageRole}>
                  {msg.role === "user" ? "You" : "Naija Affairs AI"}
                </Text>
                <Text style={styles.messageText}>{msg.content}</Text>
                {msg.role === "assistant" && (
                  <View style={styles.messageActions}>
                    <TouchableOpacity onPress={() => copyToClipboard(msg.content)}>
                      <Text style={styles.messageActionText}>Copy</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => shareText(msg.content)}>
                      <Text style={styles.messageActionText}>Share</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            ))}
          </ScrollView>
        </View>
      )}

      {/* Input Section */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Ask Your Question</Text>
        <TextInput
          value={question}
          onChangeText={setQuestion}
          placeholder="e.g., What are the traditional wedding customs in Yoruba culture?"
          placeholderTextColor="#8DD4FF"
          style={styles.questionInput}
          multiline
          textAlignVertical="top"
        />

        <View style={styles.buttonRow}>
          <TouchableOpacity
            style={[styles.primaryBtn, loading && styles.disabledBtn]}
            onPress={askQuestion}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#0A1A2F" />
            ) : (
              <Text style={styles.primaryBtnText}>Ask Question</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity style={styles.secondaryBtn} onPress={saveCurrentQuestion}>
            <Text style={styles.secondaryBtnText}>Save for Later</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );

  const renderExploreTab = () => (
    <View>
      {/* Culture Comparison Tool */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Compare Regional Cultures</Text>
        <Text style={styles.cardSubtitle}>
          Compare traditions, customs, or practices between different Nigerian regions
        </Text>

        <TextInput
          value={compareRegion1}
          onChangeText={setCompareRegion1}
          placeholder="First region/ethnic group (e.g., Yoruba)"
          placeholderTextColor="#8DD4FF"
          style={styles.shortInput}
        />

        <TextInput
          value={compareRegion2}
          onChangeText={setCompareRegion2}
          placeholder="Second region/ethnic group (e.g., Igbo)"
          placeholderTextColor="#8DD4FF"
          style={styles.shortInput}
        />

        <TextInput
          value={compareAspect}
          onChangeText={setCompareAspect}
          placeholder="What to compare (e.g., wedding customs, food, greetings)"
          placeholderTextColor="#8DD4FF"
          style={styles.shortInput}
        />

        <TouchableOpacity
          style={[styles.primaryBtn, loading && styles.disabledBtn]}
          onPress={compareCultures}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color="#0A1A2F" />
          ) : (
            <Text style={styles.primaryBtnText}>Compare Cultures</Text>
          )}
        </TouchableOpacity>

        {comparisonResult && (
          <View style={styles.resultCard}>
            <Text style={styles.resultText}>{comparisonResult}</Text>
            <View style={styles.buttonRow}>
              <TouchableOpacity
                style={styles.actionBtn}
                onPress={() => copyToClipboard(comparisonResult)}
              >
                <Text style={styles.actionBtnText}>Copy</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.actionBtn}
                onPress={() => shareText(comparisonResult)}
              >
                <Text style={styles.actionBtnText}>Share</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </View>

      {/* Learning Resources by Category */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Browse by Category</Text>
        {CATEGORIES.map((cat) => (
          <TouchableOpacity
            key={cat}
            style={styles.browseCategoryBtn}
            onPress={() => {
              setSelectedCategory(cat);
              setActiveTab("ask");
            }}
          >
            <Text style={styles.browseCategoryText}>{cat}</Text>
            <Text style={styles.browseCategoryArrow}>→</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );

  const renderSavedTab = () => (
    <View>
      {/* Saved Conversations */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Saved Conversations</Text>
        {savedConversations.length > 0 ? (
          savedConversations.map((conv) => (
            <View key={conv.id} style={styles.savedItem}>
              <View style={{ flex: 1 }}>
                <Text style={styles.savedTitle}>{conv.title}</Text>
                <Text style={styles.savedMeta}>
                  {conv.category} • {new Date(conv.createdAt).toLocaleDateString()}
                </Text>
                <Text style={styles.savedMeta}>{conv.messages.length} messages</Text>
              </View>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <TouchableOpacity
                  style={styles.iconBtn}
                  onPress={() => loadConversation(conv)}
                >
                  <Text style={styles.iconBtnText}>Load</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.iconBtn, styles.deleteBtn]}
                  onPress={() => deleteConversation(conv.id)}
                >
                  <Text style={styles.iconBtnText}>Delete</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))
        ) : (
          <Text style={styles.emptyText}>No saved conversations yet.</Text>
        )}
      </View>

      {/* Saved Questions */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Saved Questions</Text>
        {savedQuestions.length > 0 ? (
          savedQuestions.map((q) => (
            <View key={q.id} style={styles.savedItem}>
              <View style={{ flex: 1 }}>
                <Text style={styles.savedQuestion}>{q.question}</Text>
                <Text style={styles.savedMeta}>
                  {q.category} • {new Date(q.createdAt).toLocaleDateString()}
                </Text>
              </View>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <TouchableOpacity style={styles.iconBtn} onPress={() => loadQuestion(q)}>
                  <Text style={styles.iconBtnText}>Load</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.iconBtn, styles.deleteBtn]}
                  onPress={() => deleteQuestion(q.id)}
                >
                  <Text style={styles.iconBtnText}>Delete</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))
        ) : (
          <Text style={styles.emptyText}>No saved questions yet.</Text>
        )}
      </View>
    </View>
  );

  /* ==========================================
     Main Render
     ========================================== */
  return (
    <SafeAreaView style={styles.appContainer}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Naija Affairs</Text>
        <Text style={styles.headerSubtitle}>
          Learn Nigerian culture, traditions & social differences
        </Text>
      </View>

      {/* Tab Navigation */}
      <View style={styles.tabBar}>
        <TouchableOpacity
          style={[styles.tab, activeTab === "ask" && styles.activeTab]}
          onPress={() => setActiveTab("ask")}
        >
          <Text style={[styles.tabText, activeTab === "ask" && styles.activeTabText]}>
            Ask
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tab, activeTab === "explore" && styles.activeTab]}
          onPress={() => setActiveTab("explore")}
        >
          <Text style={[styles.tabText, activeTab === "explore" && styles.activeTabText]}>
            Explore
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tab, activeTab === "saved" && styles.activeTab]}
          onPress={() => setActiveTab("saved")}
        >
          <Text style={[styles.tabText, activeTab === "saved" && styles.activeTabText]}>
            Saved
          </Text>
        </TouchableOpacity>
      </View>

      {/* Content */}
      <ScrollView style={styles.content} contentContainerStyle={styles.contentInner}>
        {activeTab === "ask" && renderAskTab()}
        {activeTab === "explore" && renderExploreTab()}
        {activeTab === "saved" && renderSavedTab()}

        <View style={{ height: 40 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

/* ==========================================
   Styles - Naija Affairs Color Scheme
   ========================================== */
const styles = StyleSheet.create({
  appContainer: {
    flex: 1,
    backgroundColor: "#0A1A2F",
  },

  header: {
    padding: 20,
    paddingTop: 10,
    backgroundColor: "#0A1A2F",
  },
  headerTitle: {
    fontSize: 32,
    fontWeight: "800",
    color: "#12C2E9",
    marginBottom: 4,
  },
  headerSubtitle: {
    fontSize: 14,
    color: "#9BC9E4",
  },

  tabBar: {
    flexDirection: "row",
    backgroundColor: "#1B2D44",
    paddingHorizontal: 16,
  },
  tab: {
    flex: 1,
    paddingVertical: 14,
    alignItems: "center",
    borderBottomWidth: 3,
    borderBottomColor: "transparent",
  },
  activeTab: {
    borderBottomColor: "#00FFA3",
  },
  tabText: {
    fontSize: 16,
    fontWeight: "600",
    color: "#8DD4FF",
  },
  activeTabText: {
    color: "#00FFA3",
    fontWeight: "700",
  },

  content: {
    flex: 1,
  },
  contentInner: {
    padding: 16,
  },

  card: {
    backgroundColor: "#1B2D44",
    borderRadius: 14,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#3A7BD5",
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#12C2E9",
    marginBottom: 8,
  },
  cardSubtitle: {
    fontSize: 13,
    color: "#9BC9E4",
    marginBottom: 12,
  },

  categoryButton: {
    backgroundColor: "#0F2640",
    padding: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#3A7BD5",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  categoryButtonText: {
    color: "#E5F6FF",
    fontSize: 16,
    fontWeight: "600",
  },
  categoryButtonArrow: {
    color: "#00FFA3",
    fontSize: 14,
  },

  categoryList: {
    marginTop: 8,
  },
  categoryItem: {
    backgroundColor: "#0F2640",
    padding: 12,
    borderRadius: 8,
    marginTop: 6,
    borderWidth: 1,
    borderColor: "#2A4A6F",
  },
  categoryItemText: {
    color: "#E5F6FF",
    fontSize: 15,
  },

  quickTopicBtn: {
    backgroundColor: "#0F2640",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    marginRight: 10,
    borderWidth: 1,
    borderColor: "#3A7BD5",
  },
  quickTopicText: {
    color: "#00FFA3",
    fontSize: 13,
    fontWeight: "600",
  },

  conversationHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  smallBtn: {
    backgroundColor: "#00FFA3",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  smallBtnText: {
    color: "#0A1A2F",
    fontSize: 13,
    fontWeight: "700",
  },

  messageContainer: {
    maxHeight: 400,
  },
  messageBubble: {
    padding: 12,
    borderRadius: 12,
    marginBottom: 10,
  },
  userBubble: {
    backgroundColor: "#0F2640",
    borderWidth: 1,
    borderColor: "#3A7BD5",
    alignSelf: "flex-end",
    maxWidth: "85%",
  },
  aiBubble: {
    backgroundColor: "#1A3A5C",
    borderWidth: 1,
    borderColor: "#00FFA3",
    alignSelf: "flex-start",
    maxWidth: "85%",
  },
  messageRole: {
    fontSize: 12,
    fontWeight: "700",
    color: "#00FFA3",
    marginBottom: 4,
  },
  messageText: {
    fontSize: 15,
    color: "#E5F6FF",
    lineHeight: 22,
  },
  messageActions: {
    flexDirection: "row",
    marginTop: 8,
    gap: 12,
  },
  messageActionText: {
    fontSize: 12,
    color: "#8DD4FF",
    fontWeight: "600",
  },

  questionInput: {
    backgroundColor: "#0F2640",
    borderRadius: 10,
    padding: 12,
    color: "#E5F6FF",
    fontSize: 15,
    minHeight: 100,
    borderWidth: 1,
    borderColor: "#3A7BD5",
    marginBottom: 12,
  },

  shortInput: {
    backgroundColor: "#0F2640",
    borderRadius: 10,
    padding: 12,
    color: "#E5F6FF",
    fontSize: 15,
    borderWidth: 1,
    borderColor: "#3A7BD5",
    marginBottom: 10,
  },

  buttonRow: {
    flexDirection: "row",
    gap: 10,
  },

  primaryBtn: {
    backgroundColor: "#00FFA3",
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 10,
    flex: 1,
    alignItems: "center",
  },
  primaryBtnText: {
    color: "#0A1A2F",
    fontSize: 16,
    fontWeight: "700",
  },
  disabledBtn: {
    opacity: 0.5,
  },

  secondaryBtn: {
    backgroundColor: "#1B2D44",
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: "#3A7BD5",
    alignItems: "center",
  },
  secondaryBtnText: {
    color: "#00FFA3",
    fontSize: 14,
    fontWeight: "700",
  },

  resultCard: {
    marginTop: 16,
    backgroundColor: "#0F2640",
    padding: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#3A7BD5",
  },
  resultText: {
    color: "#E5F6FF",
    fontSize: 15,
    lineHeight: 22,
    marginBottom: 12,
  },

  actionBtn: {
    backgroundColor: "#00FFA3",
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    marginRight: 8,
  },
  actionBtnText: {
    color: "#0A1A2F",
    fontSize: 14,
    fontWeight: "700",
  },

  browseCategoryBtn: {
    backgroundColor: "#0F2640",
    padding: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#3A7BD5",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 8,
  },
  browseCategoryText: {
    color: "#E5F6FF",
    fontSize: 15,
    fontWeight: "600",
  },
  browseCategoryArrow: {
    color: "#00FFA3",
    fontSize: 18,
  },

  savedItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#2A4A6F",
  },
  savedTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#E5F6FF",
    marginBottom: 4,
  },
  savedQuestion: {
    fontSize: 14,
    color: "#E5F6FF",
    marginBottom: 4,
  },
  savedMeta: {
    fontSize: 12,
    color: "#8DD4FF",
    marginTop: 2,
  },

  iconBtn: {
    backgroundColor: "#00FFA3",
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  iconBtnText: {
    color: "#0A1A2F",
    fontSize: 13,
    fontWeight: "700",
  },
  deleteBtn: {
    backgroundColor: "#FF4D4F",
  },

  emptyText: {
    color: "#8DD4FF",
    fontSize: 14,
    textAlign: "center",
    paddingVertical: 20,
  },
});