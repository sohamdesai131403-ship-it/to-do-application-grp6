
document.addEventListener("DOMContentLoaded", () => {
    "use strict";

    const api = window.TaskFlowAPI;

    const elements = {
        messages: document.getElementById("chatMessages"),
        form: document.getElementById("chatForm"),
        input: document.getElementById("chatInput"),
        send: document.getElementById("sendButton"),
        prompts: document.getElementById("quickPrompts"),
        newChat: document.getElementById("newChatButton"),
        tasks: document.getElementById("generatedTasks"),
        empty: document.getElementById("planEmptyState"),
        planCount: document.getElementById("planCount"),
        planActions: document.getElementById("planActions"),
        selectedCount: document.getElementById("selectedTaskCount"),
        save: document.getElementById("saveTasksButton"),

/* Guided planner elements */
guidedProgress: document.getElementById("guidedProgress"),
guidedOptions: document.getElementById("guidedOptions"),
guidedStepTitle: document.getElementById("guidedStepTitle"),
guidedStepCount: document.getElementById("guidedStepCount"),
guidedProgressFill: document.getElementById("guidedProgressFill"),
guidedProgressHint: document.getElementById("guidedProgressHint"),
userName: document.getElementById("userName"),
userRole: document.getElementById("userRole"),
userAvatar: document.getElementById("userAvatar")
};
    

    if (!api || !elements.messages || !elements.form || !elements.input) {
        console.error("TaskFlow AI: Required page elements or API are missing.");
        return;
    }

    // Conversation state for the current browser session.
    let history = [];
    let generatedTasks = [];
    let isSending = false;
    let isSaving = false;

    const MAX_HISTORY = 12;
    function setupUserProfile() {
    const session = api.getSession?.() || {};
    const name = session.name || "TaskFlow User";
    const role = session.role === "admin" ? "Administrator" : "TaskFlow User";

    if (elements.userName) elements.userName.textContent = name;
    if (elements.userRole) elements.userRole.textContent = role;
    if (elements.userAvatar) {
        elements.userAvatar.textContent = name
            .split(/\s+/)
            .map(part => part[0])
            .slice(0, 2)
            .join("")
            .toUpperCase();
    }
}

    // ==========================================
// GUIDED PLANNER STATE
// ==========================================

const GUIDED_TOTAL_STEPS = 5;

let guidedPlanner = {
    active: false,
    stage: 0,
    goal: "",
    availableTime: "",
    topics: [],
    hardestTopic: "",
    planningStyle: "",
    constraints: ""
};

// Update the progress indicator.
function updateGuidedProgress(step, title, hint) {
    if (!elements.guidedProgress) return;

    elements.guidedProgress.hidden = false;

    elements.guidedStepTitle.textContent = title;
    elements.guidedStepCount.textContent =
        `Step ${step} of ${GUIDED_TOTAL_STEPS}`;

    elements.guidedProgressFill.style.width =
        `${(step / GUIDED_TOTAL_STEPS) * 100}%`;

    elements.guidedProgressHint.textContent = hint;
}

// Clear previously displayed answer buttons.
function clearGuidedOptions() {
    if (!elements.guidedOptions) return;

    elements.guidedOptions.replaceChildren();
    elements.guidedOptions.hidden = true;
}

// Display interactive answer cards.
function showGuidedOptions(options) {
    const container = elements.guidedOptions;

    if (!container) return;

    container.replaceChildren();

    options.forEach(option => {
        const button = document.createElement("button");

        button.type = "button";
        button.className = "guided-option-button";
        button.textContent = option.label;
        button.dataset.guidedValue = option.value;

        container.appendChild(button);
    });

    container.hidden = false;
}

// Add a conversation message and preserve its history.
function addGuidedMessage(role, message) {
    appendMessage(role, message);

    history.push({
        role: role,
        content: message
    });
}

// ==========================================
// GUIDED ANSWER SUGGESTIONS
// ==========================================

function getGuidedOptionsForQuestion(question) {
    const q = String(question || "").toLowerCase();

    if (/how many.*hours|available time|how much time|hours.*have|hours.*dedicate|dedicate.*hours|study.*hours/.test(q)) {
        return [
            { label: "Under 1 hour", value: "I have less than 1 hour." },
            { label: "1–2 hours", value: "I have 1–2 hours." },
            { label: "2–4 hours", value: "I have 2–4 hours." },
            { label: "4–6 hours", value: "I have 4–6 hours." },
            { label: "6+ hours", value: "I have more than 6 hours." },
            { label: "Custom time", value: "I would like to specify my available time." }
        ];
    }

    if (/difficulty|hardest|weakest|struggle/.test(q)) {
        return [
            { label: "Very difficult", value: "This topic is very difficult for me." },
            { label: "Moderate", value: "I have moderate difficulty." },
            { label: "A little difficult", value: "I need a little practice." },
            { label: "Not sure", value: "I'm not sure about my difficulty level." }
        ];
    }

    if (/break|study style|study preference/.test(q)) {
        return [
            { label: "Short sessions", value: "I prefer short study sessions." },
            { label: "Long focus sessions", value: "I prefer long study sessions." },
            { label: "Pomodoro", value: "I prefer the Pomodoro technique." },
            { label: "Flexible", value: "I prefer a flexible schedule." }
        ];
    }

    return [];
}

elements.guidedOptions?.addEventListener("click", event => {
    const button = event.target.closest(".guided-option-button");

    if (!button || isSending) return;

    const answer = button.dataset.guidedValue;

    if (!answer) return;

    clearGuidedOptions();
    sendMessage(answer);
});

    // --------------------------------------------------
    // AUTHENTICATION
    // --------------------------------------------------

    function getToken() {
        return api.getToken?.() || null;
    }

    function requireLogin() {
        if (getToken()) return true;

        appendMessage(
            "assistant",
            "Please sign in to your TaskFlow account before using the AI Planner."
        );

        elements.form.hidden = true;
        return false;
    }

    // --------------------------------------------------
    // MESSAGE HELPERS
    // --------------------------------------------------

    function appendMessage(role, text) {
        const message = document.createElement("div");
        message.className = `chat-message ${
            role === "user" ? "user-message" : "assistant-message"
        }`;

        const avatar = document.createElement("div");
        avatar.className = "message-avatar";

        const avatarIcon = document.createElement("i");
        avatarIcon.setAttribute(
            "data-lucide",
            role === "user" ? "user" : "sparkles"
        );

        avatar.appendChild(avatarIcon);

        const content = document.createElement("div");
        content.className = "message-content";

        const name = document.createElement("div");
        name.className = "message-name";
        name.textContent = role === "user" ? "You" : "TaskFlow AI";

        const bubble = document.createElement("div");
        bubble.className = "message-bubble";
        bubble.textContent = text;

        content.append(name, bubble);
        message.append(avatar, content);

        elements.messages.appendChild(message);
        elements.messages.scrollTop = elements.messages.scrollHeight;

        refreshIcons();
    }

    function refreshIcons() {
        window.lucide?.createIcons();
    }

    function showTyping() {
        const typing = document.createElement("div");
        typing.className = "chat-message assistant-message";
        typing.id = "aiTypingIndicator";

        const avatar = document.createElement("div");
        avatar.className = "message-avatar";

        const icon = document.createElement("i");
        icon.setAttribute("data-lucide", "sparkles");
        avatar.appendChild(icon);

        const indicator = document.createElement("div");
        indicator.className = "ai-typing";

        for (let i = 0; i < 3; i++) {
            indicator.appendChild(document.createElement("span"));
        }

        typing.append(avatar, indicator);
        elements.messages.appendChild(typing);

        elements.messages.scrollTop = elements.messages.scrollHeight;
        refreshIcons();
    }

    function removeTyping() {
        document.getElementById("aiTypingIndicator")?.remove();
    }

    function setSending(value) {
        isSending = value;
        elements.send.disabled = value;
        elements.input.disabled = value;
        elements.send.innerHTML = value
            ? '<i data-lucide="loader-circle"></i>'
            : '<i data-lucide="send"></i>';

        refreshIcons();
    }

    // --------------------------------------------------
    // AI API CONNECTION
    // --------------------------------------------------

    async function sendMessage(message) {
        if (isSending || !message.trim()) return;
        if (!requireLogin()) return;

        const cleanMessage = message.trim();

        appendMessage("user", cleanMessage);

        // The backend adds the newest message itself.
        // Send only previous conversation turns as history.
        const previousHistory = history.slice(-MAX_HISTORY);

        history.push({
            role: "user",
            content: cleanMessage
        });

        elements.prompts.hidden = true;
        elements.input.value = "";

        setSending(true);
        showTyping();

        try {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 90000);

            let response;

            try {
                response = await fetch(
                    `${api.API_BASE}/api/ai/planner/chat`,
                    {
                        method: "POST",
                        headers: {
                            "Content-Type": "application/json",
                            "Authorization": `Bearer ${getToken()}`
                        },
                        body: JSON.stringify({
                            message: cleanMessage,
                            history: previousHistory
                        }),
                        signal: controller.signal
                    }
                );
            } finally {
                clearTimeout(timeout);
            }

            const data = await response.json();

            if (!response.ok) {
                throw new Error(
                    data.detail || `AI request failed (${response.status}).`
                );
            }

            removeTyping();


const assistantMessage = (data.assistant_message || "").trim();
const nextQuestion = (data.next_question || "").trim();

const assistantText =
    assistantMessage || nextQuestion || "I've processed your request.";

            appendMessage("assistant", assistantText);

            // Keep the assistant response available for the next turn.
            history.push({
                role: "assistant",
                content: assistantText
            });
        // GUIDED PLANNER RESPONSE HANDLING
if (data.status === "question") {
    guidedPlanner.active = true;

    guidedPlanner.stage = Math.min(
        guidedPlanner.stage + 1,
        GUIDED_TOTAL_STEPS
    );

    const question = assistantText.toLowerCase();

    let hint = "Answer this question to personalize your plan.";

    if (/topic|chapter|subject/.test(question)) {
        hint = "Let's understand your topics one by one.";
    } else if (/hour|available time/.test(question)) {
        hint = "Choose how much time you can dedicate.";
    } else if (/difficulty|hardest|weakest/.test(question)) {
        hint = "Identify where you need the most support.";
    }

    updateGuidedProgress(
        guidedPlanner.stage,
        "PERSONALIZED PLANNING",
        hint
    );

    const options = getGuidedOptionsForQuestion(assistantText);

    if (options.length) {
        showGuidedOptions(options);
    } else {
        clearGuidedOptions();
    }
}

if (data.status === "plan") {
    guidedPlanner.active = false;
    elements.guidedProgress.hidden = true;
    clearGuidedOptions();
}

            if (data.status === "plan" && Array.isArray(data.tasks)) {
                history.push({
                    role: "assistant",
                    content: "Proposed tasks: " + JSON.stringify(data.tasks)
                });

                history = history.slice(-MAX_HISTORY);

                renderPlan(data.tasks);
            } else {
                history = history.slice(-MAX_HISTORY);
            }

        } catch (error) {
            removeTyping();

            const message = error.name === "AbortError"
                ? "The request took too long. Please try again."
                : error.message || "Unable to contact TaskFlow AI.";

            appendMessage(
                "assistant",
                `I'm sorry, I couldn't complete that request. ${message}`
            );

            console.error("TaskFlow AI error:", error);

            // Remove the failed user turn from local history.
            history = history.slice(0, -1);

        } finally {
            setSending(false);
            elements.input.focus();
        }
    }

    // --------------------------------------------------
    // TASK PLAN DISPLAY
    // --------------------------------------------------

    function createField(labelText, value, type = "text") {
        const wrapper = document.createElement("label");
        wrapper.className = "ai-edit-field";

        const label = document.createElement("span");
        label.textContent = labelText;

        const input = type === "textarea"
            ? document.createElement("textarea")
            : document.createElement("input");

        input.className = "ai-task-edit-field";
        input.value = value ?? "";

        if (type !== "textarea") {
            input.type = type;
        }

        wrapper.append(label, input);

        return { wrapper, input };
    }

    function renderPlan(tasks) {
        generatedTasks = tasks.map(task => ({
            ...task,
            selected: true
        }));

        elements.tasks.replaceChildren();
        elements.empty.hidden = true;
        elements.tasks.hidden = false;
        elements.planActions.hidden = false;

        elements.planCount.textContent =
            `${generatedTasks.length} tasks`;

        generatedTasks.forEach((task, index) => {
            const card = document.createElement("article");
            card.className = "ai-task-item";

            const heading = document.createElement("div");
            heading.className = "ai-task-heading";

            const titleField = createField(
                "Task title",
                task.title
            );

            titleField.input.maxLength = 255;

            const descriptionField = createField(
                "Description",
                task.description || "",
                "textarea"
            );

            descriptionField.input.maxLength = 5000;

            const metadata = document.createElement("div");
            metadata.className = "ai-task-meta";

            const priority = createField(
                "Priority",
                task.priority || "medium",
                "select"
            );

            const prioritySelect = document.createElement("select");
            prioritySelect.className = "ai-task-edit-field";

            ["low", "medium", "high"].forEach(value => {
                const option = document.createElement("option");
                option.value = value;
                option.textContent =
                    value.charAt(0).toUpperCase() + value.slice(1);
                prioritySelect.appendChild(option);
            });

            prioritySelect.value = task.priority || "medium";
            priority.wrapper.replaceChild(
                prioritySelect,
                priority.input
            );

            const dueDate = createField(
                "Due date",
                task.due_date || "",
                "date"
            );

            const duration = createField(
                "Estimated minutes",
                task.estimated_minutes || 30,
                "number"
            );

            duration.input.min = "1";
            duration.input.max = "1440";

            heading.appendChild(titleField.wrapper);

            const selectLabel = document.createElement("label");
            selectLabel.className = "ai-task-select";

            const checkbox = document.createElement("input");
            checkbox.type = "checkbox";
            checkbox.checked = true;
            checkbox.setAttribute(
                "aria-label",
                `Select ${task.title}`
            );

            const selectText = document.createElement("span");
            selectText.textContent = "Add this task";

            selectLabel.append(checkbox, selectText);

            const updateSelection = () => {
                generatedTasks[index].selected = checkbox.checked;
                card.classList.toggle("selected", checkbox.checked);
                updateSelectedCount();
            };

            checkbox.addEventListener("change", updateSelection);

            card.classList.add("selected");

            titleField.input.addEventListener("input", () => {
                generatedTasks[index].title =
                    titleField.input.value;
            });

            descriptionField.input.addEventListener("input", () => {
                generatedTasks[index].description =
                    descriptionField.input.value;
            });

            prioritySelect.addEventListener("change", () => {
                generatedTasks[index].priority =
                    prioritySelect.value;
            });

            dueDate.input.addEventListener("change", () => {
                generatedTasks[index].due_date =
                    dueDate.input.value;
            });

            duration.input.addEventListener("input", () => {
                generatedTasks[index].estimated_minutes =
                    Number(duration.input.value);
            });

            metadata.append(
                priority.wrapper,
                dueDate.wrapper,
                duration.wrapper
            );

            card.append(
                heading,
                descriptionField.wrapper,
                metadata,
                selectLabel
            );

            elements.tasks.appendChild(card);
        });

        updateSelectedCount();
        refreshIcons();
    }

    function updateSelectedCount() {
        const selected = generatedTasks.filter(
            task => task.selected
        ).length;

        elements.selectedCount.textContent =
            `${selected} selected`;

        elements.save.disabled =
            selected === 0 || isSaving;
    }

    // --------------------------------------------------
    // SAVE APPROVED TASKS
    // --------------------------------------------------

    async function saveSelectedTasks() {
        if (isSaving) return;

        if (!requireLogin()) return;

        const selectedTasks = generatedTasks.filter(
            task => task.selected
        );

        if (!selectedTasks.length) return;

        const invalidTask = selectedTasks.find(task =>
            !String(task.title || "").trim() ||
            !Number.isInteger(Number(task.estimated_minutes)) ||
            Number(task.estimated_minutes) < 1 ||
            Number(task.estimated_minutes) > 1440
        );

        if (invalidTask) {
            appendMessage(
                "assistant",
                "Please check the selected tasks. Every task needs a title and a valid duration between 1 and 1440 minutes."
            );
            return;
        }

        isSaving = true;
        elements.save.disabled = true;
        elements.save.textContent = "Saving tasks...";

        const successfullySaved = [];
        const failures = [];

        try {
            for (const task of selectedTasks) {
                try {
                    // Use the existing authenticated TaskFlow API.
                    await api.createTask({
                        title: String(task.title).trim(),
                        description: String(task.description || ""),
                        priority: task.priority || "medium",
                        status: "pending",
                        dueDate: task.due_date || null
                    });

                    successfullySaved.push(task);

                } catch (error) {
                    failures.push({
                        title: task.title,
                        message: error.message
                    });
                }
            }

            // Remove only successfully saved tasks.
            generatedTasks = generatedTasks.filter(
                task => !successfullySaved.includes(task)
            );

            if (generatedTasks.length) {
                renderPlan(generatedTasks);
            } else {
                elements.tasks.replaceChildren();
                elements.tasks.hidden = true;
                elements.empty.hidden = false;
                elements.planActions.hidden = true;
                elements.planCount.textContent = "0 tasks";
            }

            if (successfullySaved.length) {
                appendMessage(
                    "assistant",
                    `Successfully added ${successfullySaved.length} task(s) to your TaskFlow account. You can find them in your Task List.`
                );
            }

            if (failures.length) {
                appendMessage(
                    "assistant",
                    `${failures.length} task(s) could not be saved. Their cards remain available for you to retry.`
                );
                console.error("Task save errors:", failures);
            }

        } finally {
            isSaving = false;
            elements.save.innerHTML =
                '<i data-lucide="check-check"></i> Add selected tasks';

            updateSelectedCount();
            refreshIcons();
        }
    }

    // --------------------------------------------------
    // NEW CONVERSATION
    // --------------------------------------------------

    function startNewConversation() {
        history = [];
        generatedTasks = [];

        elements.messages.replaceChildren();
        elements.tasks.replaceChildren();

        elements.tasks.hidden = true;
        elements.empty.hidden = false;
        elements.planActions.hidden = true;

        elements.planCount.textContent = "0 tasks";
        elements.input.value = "";
        elements.prompts.hidden = false;

        appendMessage(
            "assistant",
            "Welcome back! What would you like to accomplish today? Tell me about your goal, and I'll help you create a realistic plan."
        );
    }

    // --------------------------------------------------
    // EVENT LISTENERS
    // --------------------------------------------------

    elements.form.addEventListener("submit", event => {
        event.preventDefault();

        const message = elements.input.value.trim();

        if (message) {
            sendMessage(message);
        }
    });

    elements.input.addEventListener("keydown", event => {
        if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            elements.form.requestSubmit();
        }
    });

    elements.prompts?.addEventListener("click", event => {
        const button = event.target.closest("[data-prompt]");

        if (!button) return;

        sendMessage(button.dataset.prompt || "");
    });

    elements.newChat?.addEventListener("click", () => {
        if (isSending || isSaving) return;
        startNewConversation();
    });

    elements.save?.addEventListener("click", saveSelectedTasks);

    // --------------------------------------------------
    // INITIALIZE
    // --------------------------------------------------

    refreshIcons();
    requireLogin();
    setupUserProfile();

    console.log("TaskFlow AI Planner initialized successfully.");
});