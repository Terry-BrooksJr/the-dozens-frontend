/**
 * Report Joke Modal - Initialization
 * Runs after allModalsLoaded so elements exist in the DOM.
 */

document.addEventListener('allModalsLoaded', function () {
    const form = document.getElementById('report-joke-form');
    if (!form) return;

    const modal = document.getElementById('report-a-joke-modal');
    const anonymousCheckbox = document.getElementById('id_anonymous');
    const contactCheckbox = document.getElementById('id_post_review_contact_desired');
    const reporterFields = document.querySelectorAll('.reporter-fields input');
    const emailField = document.getElementById('id_reporter_email');
    const rationale = document.getElementById('id_rationale_for_review');
    const charCount = document.getElementById('char-count');
    const submitBtn = document.getElementById('submit-report');
    const alertContainer = document.getElementById('form-alerts');

    // -------------------------------------------------------------------------
    // Reference ID autocomplete (server-side search)
    // -------------------------------------------------------------------------
    // GET /api/v2.0.0/insults/reference-ids/?search=<term> returns the first
    // page (10) of active IDs containing the term. Asking the server per
    // keystroke keeps each response small however many jokes exist, instead
    // of downloading every ID up front. jQuery UI's `delay` debounces typing
    // and its request counter drops responses that arrive out of order.
    //
    // The results are also filtered here, so an API that doesn't support
    // `search` yet can never suggest an ID that doesn't match.
    const matchesTerm = (term) => (id) => id.toLowerCase().includes(term.toLowerCase());

    async function searchReferenceIds(term) {
        const page = await window.dozensAPI.getReferenceIds({ search: term });
        const ids = Array.isArray(page?.results) ? page.results : [];
        return ids.filter(matchesTerm(term));
    }

    let autocompleteInitialized = false;

    function initializeReferenceIds() {
        if (autocompleteInitialized) return;
        const autoCompleteInput = $('#id_insult_reference_id');
        if (!autoCompleteInput.length || typeof autoCompleteInput.autocomplete !== 'function') {
            console.warn('[ReportJoke] Autocomplete unavailable. Skipping autocomplete initialization.');
            return;
        }

        autoCompleteInput.autocomplete({
            source: function (request, response) {
                searchReferenceIds(request.term.trim())
                    .then(response)
                    .catch(error => {
                        console.warn('[ReportJoke] Reference ID search failed:', error);
                        response([]);
                    });
            },
            minLength: 2,
            delay: 250,
            appendTo: '#report-a-joke-modal'
        });
        autocompleteInitialized = true;
        console.log('[ReportJoke] Reference ID autocomplete initialized (server-side search).');
    }
    $(document).on('shown.bs.modal', '#report-a-joke-modal', initializeReferenceIds);
    // -------------------------------------------------------------------------
    // Modal trigger
    // -------------------------------------------------------------------------
    const reportTrigger = document.getElementById('reportAJokeTrigger');
    if (reportTrigger) {
        reportTrigger.addEventListener('click', function (e) {
            e.preventDefault();
            const bootstrapModal = new bootstrap.Modal(modal, {
                backdrop: true,
                keyboard: true,
                focus: true
            });
            bootstrapModal.show();
        });
    }

    // -------------------------------------------------------------------------
    // Anonymous checkbox — toggle required state on name fields
    // -------------------------------------------------------------------------
    anonymousCheckbox.addEventListener('change', function () {
        const isAnonymous = this.checked;
        reporterFields.forEach(field => {
            if (isAnonymous) {
                field.removeAttribute('required');
                field.closest('.form-group').classList.add('text-muted');
            } else {
                field.setAttribute('required', 'required');
                field.closest('.form-group').classList.remove('text-muted');
            }
        });
        document.querySelectorAll('.required-asterisk').forEach(marker => {
            marker.style.display = isAnonymous ? 'none' : 'inline';
        });
    });

    // -------------------------------------------------------------------------
    // Contact checkbox — toggle required state on email field
    // -------------------------------------------------------------------------
    contactCheckbox.addEventListener('change', function () {
        const wantsContact = this.checked;
        const emailRequiredMarker = document.querySelector('.email-required-asterisk');
        if (wantsContact) {
            emailField.setAttribute('required', 'required');
            emailRequiredMarker.style.display = 'inline';
        } else {
            emailField.removeAttribute('required');
            emailRequiredMarker.style.display = 'none';
        }
    });

    // -------------------------------------------------------------------------
    // Character counter — updates on every keystroke
    // -------------------------------------------------------------------------
    rationale.addEventListener('input', function () {
        const count = this.value.length;
        charCount.textContent = count;
        if (count >= 70) {
            charCount.style.color = 'green';
        } else if (count >= 50) {
            charCount.style.color = 'orange';
        } else {
            charCount.style.color = 'red';
        }
    });

    // -------------------------------------------------------------------------
    // Form submission via DozensAPIClient.reportJoke
    // -------------------------------------------------------------------------
    form.addEventListener('submit', async function (e) {
        e.preventDefault();
        alertContainer.innerHTML = '';

        const spinner = submitBtn.querySelector('.spinner-border');
        spinner.style.display = 'inline-block';
        submitBtn.disabled = true;

        const data = Object.fromEntries(new FormData(form));
        // Whether the ID exists is left to the API: reference-ID searches are
        // cached for up to 10 minutes, so a client-side miss can be stale.
        // An unknown ID comes back as a 400 and shows on the ID field.
        const errors = validateForm(data);

        if (errors.length > 0) {
            showErrors(errors);
            resetSubmitButton();
            return;
        }

        try {
            const response = await window.dozensAPI.reportJoke(buildPayload(data));

            if (response.status === 'SUCCESS') {
                const githubUrl = response.github_url;
                resetSubmitButton();
                form.reset();
                charCount.textContent = '0';
                charCount.style.color = '';
                const modalInstance = bootstrap.Modal.getInstance(modal);
                modal.addEventListener('hidden.bs.modal', function onHidden() {
                    modal.removeEventListener('hidden.bs.modal', onHidden);
                    Swal.fire({
                        icon: 'success',
                        title: 'Report Submitted!',
                        html: `Your joke report has been submitted successfully.<br><br>
                               Track the status of your report:<br>
                               <a href="${githubUrl}" target="_blank" rel="noopener">${githubUrl}</a>`,
                        confirmButtonText: 'Got it',
                        confirmButtonColor: '#770071'
                    }).then(() => {
                        document.body.classList.remove('modal-open');
                        document.body.style.overflow = '';
                        document.body.style.paddingRight = '';
                        document.querySelectorAll('.modal-backdrop').forEach(el => el.remove());
                    });
                }, { once: true });
                if (modalInstance) modalInstance.hide();
            } else {
                throw new Error('Unexpected response status');
            }
        } catch (error) {
            console.error('[ReportJoke] Submission error:', error);
            resetSubmitButton();
            // 400: the API rejected the report; show its reasons on the form.
            if (error.status === 400 && error.data?.errors) {
                showErrors(serverErrors(error.data.errors));
                return;
            }
            Swal.fire({
                icon: 'error',
                title: 'Submission Failed',
                text: failureMessage(error),
                confirmButtonColor: '#770071'
            });
        }
    });

    // -------------------------------------------------------------------------
    // Helpers
    // -------------------------------------------------------------------------
    function failureMessage(error) {
        // 422: a valid report, but the review ticket couldn't be opened.
        if (error.status === 422) {
            return 'Your report was valid, but we could not open a review ticket right now. Please try again later.';
        }
        // 429: reports have their own hourly limit (each opens a GitHub issue).
        if (error.status === 429) {
            const minutes = error.retryAfter ? Math.ceil(error.retryAfter / 60) : null;
            const wait = minutes ? `in ${minutes} minute${minutes === 1 ? '' : 's'}` : 'later';
            return `You've sent as many reports as we can take for now. Please try again ${wait}.`;
        }
        return 'Failed to submit your report. Please try again later.';
    }

    function validateForm(data) {
        const errors = [];

        const refId = data.insult_reference_id?.trim();
        if (!refId) {
            errors.push({ field: 'id_insult_reference_id', message: 'Insult Reference ID is required' });
        }
        if (!data.review_type) {
            errors.push({ field: 'id_review_type', message: 'Please select a review type' });
        }

        const isAnonymous = data.anonymous === 'on';
        if (!isAnonymous) {
            if (!data.reporter_first_name?.trim()) {
                errors.push({ field: 'id_reporter_first_name', message: 'First name is required when not submitting anonymously' });
            }
            if (!data.reporter_last_name?.trim()) {
                errors.push({ field: 'id_reporter_last_name', message: 'Last name is required when not submitting anonymously' });
            }
        }

        if (data.post_review_contact_desired === 'on' && !data.reporter_email?.trim()) {
            errors.push({ field: 'id_reporter_email', message: 'Email address is required if you want to be contacted' });
        }

        if ((data.rationale_for_review || '').trim().length < 70) {
            errors.push({ field: 'id_rationale_for_review', message: 'Please ensure your review reason is 70 characters or more' });
        }

        return errors;
    }

    /**
     * JSON body for POST /api/v2.0.0/reports/. Checkboxes become booleans.
     * Names are sent only when the report isn't anonymous (the API stores
     * whatever it receives), and the email only when the reporter asked to be
     * contacted. Fields left undefined are dropped by JSON.stringify.
     */
    function buildPayload(data) {
        const anonymous = data.anonymous === 'on';
        const wantsContact = data.post_review_contact_desired === 'on';
        const optional = text => (text || '').trim() || undefined;
        return {
            insult_reference_id: data.insult_reference_id.trim(),
            review_type: data.review_type,
            anonymous,
            post_review_contact_desired: wantsContact,
            rationale_for_review: data.rationale_for_review.trim(),
            reporter_first_name: anonymous ? undefined : optional(data.reporter_first_name),
            reporter_last_name: anonymous ? undefined : optional(data.reporter_last_name),
            reporter_email: wantsContact ? optional(data.reporter_email) : undefined
        };
    }

    /**
     * Turn the API's {"errors": {field: [messages]}} into form errors.
     * Field errors attach to their input; the rest (non_field_errors) are
     * shown in the alert. "Invalid Insult ID" belongs to the ID field.
     */
    function serverErrors(apiErrors) {
        const errors = [];
        Object.entries(apiErrors).forEach(([field, messages]) => {
            [].concat(messages).forEach(message => {
                const text = String(message);
                if (field === 'non_field_errors' && /insult id/i.test(text)) {
                    errors.push({ field: 'id_insult_reference_id', message: text });
                } else {
                    errors.push({ field: `id_${field}`, message: text });
                }
            });
        });
        return errors;
    }

    function showErrors(errors) {
        document.querySelectorAll('.is-invalid').forEach(el => el.classList.remove('is-invalid'));
        errors.forEach(({ field, message }) => {
            const el = document.getElementById(field);
            if (el) {
                el.classList.add('is-invalid');
                const feedback = el.parentNode.querySelector('.invalid-feedback');
                if (feedback) feedback.textContent = message;
            }
        });
        // Errors with no matching input (e.g. non_field_errors) go in the alert.
        const unplaced = errors
            .filter(({ field }) => !document.getElementById(field))
            .map(({ message }) => message);
        const summary = unplaced.length ? ` ${unplaced.join(' ')}` : '';
        showAlert('error', `Please correct the errors below and try again.${summary}`);
    }

    function showAlert(type, message) {
        const alertClass = type === 'success' ? 'alert-success' : 'alert-danger';
        const icon = type === 'success' ? '✓' : '⚠️';
        alertContainer.innerHTML = `
            <div class="alert ${alertClass} alert-dismissible fade show" role="alert">
                <strong>${icon}</strong> <span class="alert-message"></span>
                <button type="button" class="btn-close" data-bs-dismiss="alert"></button>
            </div>`;
        // textContent, not innerHTML: the message can include API text.
        alertContainer.querySelector('.alert-message').textContent = message;
    }

    function resetSubmitButton() {
        submitBtn.querySelector('.spinner-border').style.display = 'none';
        submitBtn.disabled = false;
    }
});



console.log('[ReportJoke] Report Joke Modal script loaded');
