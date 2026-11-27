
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
        save: document.getElementById("saveTasksButton")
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

            const assistantText =
                data.assistant_message ||
                data.next_question ||
                "I've processed your request.";

            appendMessage("assistant", assistantText);

            // Keep the assistant response available for the next turn.
            history.push({
                role: "assistant",
                content: assistantText
            });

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

    console.log("TaskFlow AI Planner initialized successfully.");
});
