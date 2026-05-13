/**
 * Core Node.js Modules:
 * 'http' provides functionality to act as a server or client.
 * 'child_process' (execSync) allows the script to run shell commands 
 * synchronously, blocking execution until the command finishes.
 */
const http = require('http');
const { execSync } = require('child_process');

/**
 * 1. Logging Configuration
 * A centralized utility to standardize log output. 
 * Includes an ISO timestamp and severity level (e.g., INFO, ERROR).
 */
const log = (level, msg) => {
    console.log(`${new Date().toISOString()} - ${level} - ${msg}`);
};

/**
 * 2. Data Structures / Configuration
 * This mimics the 'Dataclass' pattern from other languages (like Python).
 * It centralizes environment variables and static endpoints.
 */
const EnvVars = {
    // Retrieves values from the system environment to keep secrets/config out of the source code.
    AppName: process.env.APP_NAME,
    Token: process.env.API_TOKEN
};

const HostnameRequest = {
    // List of internal and external API base URLs used for machine orchestration.
    Hosts: ["http://_api.internal:4280", "https://api.machines.dev"]
};

/**
 * 3. Helper Functions
 * Utility to clean and reformat date strings for better readability.
 */
const formatDate = (stringDate) => {
    // If the input is null or undefined, return a placeholder.
    if (!stringDate) return "N/A";

    /**
     * Defensive cleaning: 
     * Some API responses might include leading characters (like '<') 
     * which would break the Date constructor. This regex removes them.
     */
    const rawDate = stringDate.replace(/^<+/, ""); 
    
    const date = new Date(rawDate);
    
    /**
     * Standardizes the output format:
     * Converts "2023-10-27T10:00:00.000Z" -> "2023-10-27 10:00:00"
     */
    return date.toISOString().replace('T', ' ').split('.')[0];
};

/**
 * Executes a terminal command (wget) as a fallback mechanism.
 * This bypasses the native Node.js 'http' module to use the system's 
 * installed wget utility, which can be useful in restricted shell environments.
 * 
 * @param {string} host - The base URL of the API.
 * @param {object} appSets - Object containing AppName and Token.
 * @returns {object} - An object containing either the parsed JSON data or an error message.
 */
const sendRequestTerminal = (host, appSets) => {
    // Construct the endpoint URL using Template Literals
    const url = `${host}/v1/apps/${appSets.AppName}/machines`;
    
    /**
     * Constructing the wget command:
     * -qO-: Quiet mode (no logs), Output to stdout (so Node can capture it)
     * --header: Passes the API token for Bearer authentication
     */
    const command = `wget -qO- --header="Authorization: Bearer ${appSets.Token}" --header="Content-Type: application/json" "${url}"`;

    try {
        // execSync runs the command and waits for the response. 
        // We set a 10-second timeout to prevent the script from hanging indefinitely.
        const output = execSync(command, { encoding: 'utf8', timeout: 10000 });
        
        // Convert the string output from the terminal back into a JavaScript object
        return { data: JSON.parse(output), err: null };
    } catch (e) {
        // If wget fails (e.g., 404, network down), catch the error to prevent a crash
        return { data: null, err: e.message };
    }
};

/**
 * Orchestrates fetching data from multiple hosts (Failover Logic).
 * It iterates through available hosts until it gets a successful response.
 * 
 * @returns {object} - A formatted list of machine data or an error if all hosts fail.
 */
const getFlyMachineData = () => {
    let appDataMachines = [];

    // Loop through the list of hosts defined in HostnameRequest
    for (const host of HostnameRequest.Hosts) {
        log("INFO", `Checking on ${host}`);
        const result = sendRequestTerminal(host, EnvVars);

        // If the request was successful and returned data
        if (!result.err && result.data) {
            /**
             * Data Transformation (Mapping):
             * Converts the raw API response (which might use snake_case) 
             * into a clean, standardized JavaScript object format.
             */
            appDataMachines = result.data.map(item => ({
                id: item.id,
                name: item.name,
                image: item.config?.image, // Using Optional Chaining in case config is missing
                createdAt: formatDate(item.created_at), // Formats raw date via our helper
                region: item.region,
                privateIp: item.private_ip,
                state: item.state
            }));
            
            // Success! Exit the loop so we don't ping the remaining hosts.
            break; 
        }
    }

    // Final check: if the list is still empty, report a total failure.
    return { 
        data: appDataMachines, 
        err: appDataMachines.length ? null : "Failed to fetch on all hosts" 
    };
};

/**
 * 3. (Continued) UI Parser
 * Generates an HTML string from the array of machine objects.
 * Uses a Description List (<dl>) for a structured, key-value visual layout.
 * 
 * @param {Array} machines - Array of machine objects from getFlyMachineData.
 * @returns {string} - Raw HTML string.
 */
const responseParser = (machines) => {
    // Empty state handling: ensures the page doesn't look broken if no data exists.
    if (!machines || machines.length === 0) return "<p>No machines found.</p>";

    // .map() creates a block of HTML for every machine in the list.
    return machines.map(m => `
        <dl>
            <dt>Machine ID</dt><dd>${m.id}</dd>
            <dt>Machine Name</dt><dd>${m.name}</dd>
            <dt>Image</dt><dd>${m.image}</dd>
            <dt>Created At</dt><dd>${m.createdAt}</dd>
            <dt>Region</dt><dd>${m.region}</dd>
            <dt>Private IP</dt><dd>${m.privateIp}</dd>
            <dt>State</dt><dd>${m.state}</dd>
        </dl>
        <hr>
    `).join(''); // Joins the array of strings into one continuous HTML string.
};

/**
 * 4. Server Logic
 * Defines how the server responds to incoming browser requests.
 */
const server = http.createServer((req, res) => {
    /**
     * Health Check Endpoint:
     * Used by load balancers or monitoring tools to verify the service is "alive"
     * without triggering the heavy machine data logic.
     */
    if (req.url === '/health') {
        res.writeHead(200);
        return res.end("OK");
    }

    try {
        // 1. Fetch the data (executes the wget failover logic)
        const result = getFlyMachineData();
        
        // 2. Convert the data into HTML snippets
        const content = responseParser(result.data);

        // 3. Wrap snippets in a full HTML document skeleton
        const html = `
            <html>
                <head><meta charset="UTF-8"></head>
                <body>
                    <h1>This is Data Of Your Machines</h1>
                    ${content}
                </body>
            </html>
        `;

        /**
         * HTTP Response Headers:
         * Tells the browser to interpret the text as HTML (UTF-8) 
         * and specifies the exact size of the data being sent.
         */
        res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Length': Buffer.byteLength(html)
        });
        res.end(html);

    } catch (e) {
        // Global error handling for the request-response cycle
        log("ERROR", `Request failed: ${e.message}`);
        res.writeHead(500);
        res.end(`Internal Server Error: ${e.message}`);
    }
});

/**
 * 5. Execution & Initialization
 * Defines the network interface and starts the process.
 */
const PORT = 3000;
const ADDRESS = '0.0.0.0'; // Listens on all available network interfaces (Standard for Docker/Cloud)

// Pre-flight checks: Warn the user if environment variables are missing before starting.
if (!EnvVars.AppName) log("INFO", "App name has not been set");
if (!EnvVars.Token) log("INFO", "Token has not been set");
else log("INFO", `Data for App: ${EnvVars.AppName} set, preparing to start`);

/**
 * Start the Server:
 * The script will now stay running and "listen" for traffic on Port 3000.
 */
server.listen(PORT, ADDRESS, () => {
    log("INFO", `APP active at http://${ADDRESS}:${PORT}`);
    log("INFO", `Health check at http://${ADDRESS}:${PORT}/health`);
});